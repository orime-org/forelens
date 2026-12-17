import { useEffect, useRef } from 'react'
import { bridge, type AppSettings } from '../bridge.js'
import type { Translate } from '../i18n.js'
import { BREAKDOWN_FENCE, splitReply } from './breakdown.js'
import type { Workspace, WorkspaceAction } from './workspace.js'

type Program = 'claude' | 'codex'
const PROGRAM: Record<NonNullable<AppSettings['worker']>, Program | null> = { claude: 'claude', chatgpt: 'codex', apiKey: null }

const BREAKDOWN = `Whenever you have a breakdown, or change it, end your reply with the whole of it as JSON in a fenced block marked ${BREAKDOWN_FENCE}; ForeLens reads it into the project's scene list, script and asset library, gives each place a scene agent that builds its scenes' sets, and does not show the block in the chat. Write its names and text in the user's language. Shape: {"scenes":[{"title":"","summary":"","place":"","shots":[{"title":"","description":""}],"script":[{"type":"sceneHeading|action|character|dialogue","text":""}]}],"characters":[{"name":"","description":""}],"places":[{"name":"","description":""}],"props":[{"name":"","description":""}],"missing":[""]}`

const SET_BUILDING = [
  'The project folder is your working folder. Each scene has its own 3D set in scenes/<scene id>/scene.json; read it before you change it. The 3D space is empty, in metres, with y up and the ground at y = 0.',
  'Built-in models are in world/prefabs (people and furniture): place one by adding it to the scene\'s "entities" ({"<id>": {"prefab": "<built-in name>", "name": "<what it is>"}}) and "startState.transforms" ({"<id>": {"position": [x, y, z], "yawDeg": 0}}).',
  'For anything the built-in models do not cover, use a model already in models/ or make one: a glTF binary (.glb) under models/, written with code or brought in, listed in the scene\'s "models" ({"id", "name", "file": "models/<file>.glb", "position", "rotation" in degrees, "scale"}).',
  'ForeLens shows the set as soon as the file is saved. Build what the script needs for the scene and say in your reply what you built.',
].join('\n')

// What an agent is told with every turn of its one session: who it is in the crew, what it is responsible for, and
// what its role needs to work in the project.
export function instructionsFor(ws: Pick<Workspace, 'agents'>, agentId: string): string {
  const agent = ws.agents.find((a) => a.id === agentId)!
  const crew = ws.agents.map((a) => `- ${a.name} (${a.template})${a.id === agentId ? ' — you' : ''}`).join('\n')
  return [
    `You are ${agent.name}, the ${agent.template} agent of a film crew in ForeLens, a desktop app for film previsualization: scenes are blocked out in 3D with white models and camera moves before real video is generated with AI models.`,
    `What you are responsible for: ${agent.description}`,
    `The crew:\n${crew}`,
    'Reply in the language the user writes in. When something you need is unclear, ask the user with the ask_user tool before you act, and carry on with their answers. When the script or another agent\'s work changes, bring your own work in line with it.',
    ...(agent.template === 'director' ? ['Read what the user writes and the files they give you; tell them what you understood and how you break it down into scenes, shots, characters, places and props, and ask about anything missing. If there is no story yet, write one with them. Building the 3D sets is the scene agents\' work.', BREAKDOWN] : []),
    ...(agent.template === 'location' ? [SET_BUILDING] : []),
  ].join('\n\n')
}

// What the user just said to the agent, with the local paths of the files they gave with it.
export function turnMessage(ws: Pick<Workspace, 'messages'>, taskId: string): string {
  const said = ws.messages.find((m) => m.taskId === taskId && m.from !== m.agentId)
  if (!said) return ''
  const files = said.attachments.map((f) => `- ${f.name}${f.path ? `: ${f.path}` : ' (no local path)'}`)
  return files.length > 0 ? `${said.text}\n\nFiles:\n${files.join('\n')}` : said.text
}

// The part of a reply still being written that the user reads: the breakdown block is cut off as soon as it starts.
const shownWhileWriting = (raw: string): string => {
  const at = raw.indexOf('```' + BREAKDOWN_FENCE)
  return (at < 0 ? raw : raw.slice(0, at)).trimEnd()
}

const dirOf = (path: string): string => path.slice(0, path.lastIndexOf('/')) || '/'

// Runs the user's own coding agent for each queued message to an agent in the open project, one run per agent at a
// time; the reply streams into one message of that project, and a breakdown at its end is applied when it is done.
export function useAgentRuns(ws: Workspace | null, dispatchTo: (projectId: string, action: WorkspaceAction) => void, worker: AppSettings['worker'] | undefined, t: Translate): void {
  const running = useRef(new Map<string, { projectId: string; agentId: string; taskId: string; raw: string; thinking: string; thoughtMs?: number; tool: string | null; startedAt: number }>())

  useEffect(
    () =>
      bridge.onAgentEvent((e) => {
        const run = running.current.get(e.runId)
        if (!run) return
        // Thinking stops when the reply starts to be written, or when the run ends.
        const thought = (): { text: string; ms?: number } | undefined => (run.thinking || run.thoughtMs !== undefined ? { text: run.thinking, ...(run.thoughtMs !== undefined ? { ms: run.thoughtMs } : {}) } : undefined)
        const reply = (text: string): void => {
          const thinking = thought()
          dispatchTo(run.projectId, { type: 'agentStream', id: e.runId, agentId: run.agentId, taskId: run.taskId, text, ...(thinking ? { thinking } : {}), tool: run.tool })
        }
        if (e.kind === 'thinking') {
          run.thinking += e.text
          reply(shownWhileWriting(run.raw))
          return
        }
        if (e.kind === 'tool') {
          run.tool = e.tool
          reply(shownWhileWriting(run.raw))
          return
        }
        if (e.kind === 'delta' && run.thoughtMs === undefined && run.thinking) run.thoughtMs = Date.now() - run.startedAt
        if (e.kind === 'done' || e.kind === 'error') {
          run.tool = null
          if (run.thinking && run.thoughtMs === undefined) run.thoughtMs = Date.now() - run.startedAt
        }
        if (e.kind === 'ask') {
          dispatchTo(run.projectId, { type: 'agentAsk', agentId: run.agentId, taskId: run.taskId, callId: e.callId, card: e.card })
          return
        }
        if (e.kind === 'delta') {
          run.raw += e.text
          reply(shownWhileWriting(run.raw))
          return
        }
        running.current.delete(e.runId)
        if (e.kind === 'done') {
          const { text, breakdown } = splitReply(e.text)
          reply(text)
          if (breakdown) dispatchTo(run.projectId, { type: 'applyBreakdown', breakdown })
        } else {
          dispatchTo(run.projectId, { type: 'agentReply', agentId: run.agentId, taskId: run.taskId, text: t('agent.failed', { message: e.message }) })
        }
        dispatchTo(run.projectId, { type: 'taskStatus', taskId: run.taskId, status: e.kind === 'done' ? 'done' : 'failed' })
      }),
    [dispatchTo, t],
  )

  useEffect(() => {
    if (!ws || ws.project.source === 'sample') return
    const busy = new Set([...running.current.values()].filter((r) => r.projectId === ws.project.id).map((r) => r.agentId))
    const task = ws.tasks.find((x) => x.status === 'queued' && (x.source === 'message' || x.source === 'delegation') && !busy.has(x.agentId))
    if (!task) return
    const projectId = ws.project.id
    const fail = (text: string): void => {
      dispatchTo(projectId, { type: 'agentReply', agentId: task.agentId, taskId: task.id, text })
      dispatchTo(projectId, { type: 'taskStatus', taskId: task.id, status: 'failed' })
    }
    const program = worker ? PROGRAM[worker] : null
    if (!program) {
      fail(t('agent.apiKeyLater'))
      return
    }
    const runId = `run-${task.id}`
    running.current.set(runId, { projectId, agentId: task.agentId, taskId: task.id, raw: '', thinking: '', tool: null, startedAt: Date.now() })
    dispatchTo(projectId, { type: 'taskStatus', taskId: task.id, status: 'in_progress' })
    dispatchTo(projectId, { type: 'agentStream', id: runId, agentId: task.agentId, taskId: task.id, text: '' })
    const message = turnMessage(ws, task.id)
    const history = ws.messages
      .filter((m) => m.agentId === task.agentId && m.taskId !== task.id && m.text)
      .map((m) => `${m.from === 'user' ? 'User' : 'You'}: ${m.text}`)
      .join('\n\n')
    const dirs = [...new Set(ws.messages.flatMap((m) => m.attachments).flatMap((a) => (a.path ? [dirOf(a.path)] : [])))]
    void bridge.agentStatus(program).then((status) => {
      if (status.installed && status.loggedIn) return bridge.runAgent({ runId, program, projectId, agentId: task.agentId, root: ws.project.root, instructions: instructionsFor(ws, task.agentId), message, history, dirs })
      running.current.delete(runId)
      fail(t(status.installed ? `agent.notLoggedIn.${program}` : `agent.notInstalled.${program}`))
    })
  }, [ws, worker, dispatchTo, t])
}

// Writes each finished message of a project kept in a folder into that folder's chat log. A reply still being written
// waits until its task is done or failed; a file's in-memory picture (a blob: URL) is left out, its path is kept.
export function useChatLog(ws: Workspace | null): void {
  const written = useRef(new Set<string>())
  useEffect(() => {
    const root = ws?.project.root
    if (!ws || !root) return
    for (const m of ws.messages) {
      const key = `${root}\n${m.id}`
      if (written.current.has(key)) continue
      const task = m.taskId ? ws.tasks.find((x) => x.id === m.taskId) : undefined
      if (m.from !== 'user' && task && (task.status === 'queued' || task.status === 'in_progress')) continue
      written.current.add(key)
      void bridge.appendChat(root, { ...m, attachments: m.attachments.map((a) => (a.url.startsWith('blob:') ? { ...a, url: '' } : a)) })
    }
  }, [ws])
}

// Keeps a folder project's scenes (without their files), script, asset list, crew and tasks in its records file.
export function useRecordsLog(ws: Workspace | null): void {
  const root = ws?.project.root ?? null
  const scenes = ws?.scenes
  const script = ws?.script
  const assets = ws?.assets
  const agents = ws?.agents
  const tasks = ws?.tasks
  useEffect(() => {
    if (!root || !scenes || !script || !assets || !agents || !tasks) return
    const timer = setTimeout(() => void bridge.saveRecords(root, { scenes: scenes.map(({ files: _files, ...rest }) => rest), script, assets: assets.map((a) => (a.url?.startsWith('blob:') ? { ...a, url: null } : a)), agents, tasks }), 500)
    return () => clearTimeout(timer)
  }, [root, scenes, script, assets, agents, tasks])
}
