import { useEffect, useRef } from 'react'
import { bridge, type AppSettings } from '../bridge.js'
import type { Translate } from '../i18n.js'
import { BREAKDOWN_FENCE, splitReply } from './breakdown.js'
import type { Workspace, WorkspaceAction } from './workspace.js'

type Program = 'claude' | 'codex'
const PROGRAM: Record<NonNullable<AppSettings['worker']>, Program | null> = { claude: 'claude', chatgpt: 'codex', apiKey: null }

// Who the director is and how it answers; given to its program with every turn of its one session.
export const DIRECTOR_INSTRUCTIONS = [
  'You are the director agent in ForeLens, a desktop app for film previsualization: scenes are blocked out with white models and camera moves before real video is generated with AI models.',
  'The user works on a project with you. Read what they write and the files they give you, and reply to them in the language they write in.',
  'Tell them what you understood (the story, the people, what each file is) and how you break it down into scenes, shots, characters, places and props, and ask about anything that is missing. If there is no story yet, write one with them.',
  `Whenever you have a breakdown, or change it, end your reply with the whole of it as JSON in a fenced block marked ${BREAKDOWN_FENCE}; ForeLens reads it into the project's scene list, script and asset library and does not show it in the chat. Write its names and text in the user's language. Shape: {"scenes":[{"title":"","summary":"","place":"","shots":[{"title":"","description":""}],"script":[{"type":"sceneHeading|action|character|dialogue","text":""}]}],"characters":[{"name":"","description":""}],"places":[{"name":"","description":""}],"props":[{"name":"","description":""}],"missing":[""]}`,
].join('\n\n')

// What the user just said to the agent, with the local paths of the files they gave with it.
export function turnMessage(ws: Pick<Workspace, 'messages'>, taskId: string): string {
  const said = ws.messages.find((m) => m.taskId === taskId && m.from === 'user')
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
  const running = useRef(new Map<string, { projectId: string; agentId: string; taskId: string; raw: string }>())

  useEffect(
    () =>
      bridge.onAgentEvent((e) => {
        const run = running.current.get(e.runId)
        if (!run) return
        const reply = (text: string): void => dispatchTo(run.projectId, { type: 'agentStream', id: e.runId, agentId: run.agentId, taskId: run.taskId, text })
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
    const task = ws.tasks.find((x) => x.status === 'queued' && x.source === 'message' && !busy.has(x.agentId))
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
    running.current.set(runId, { projectId, agentId: task.agentId, taskId: task.id, raw: '' })
    dispatchTo(projectId, { type: 'taskStatus', taskId: task.id, status: 'in_progress' })
    const message = turnMessage(ws, task.id)
    const history = ws.messages
      .filter((m) => m.agentId === task.agentId && m.taskId !== task.id && m.text)
      .map((m) => `${m.from === 'user' ? 'User' : 'You'}: ${m.text}`)
      .join('\n\n')
    const dirs = [...new Set(ws.messages.flatMap((m) => m.attachments).flatMap((a) => (a.path ? [dirOf(a.path)] : [])))]
    void bridge.agentStatus(program).then((status) => {
      if (status.installed && status.loggedIn) return bridge.runAgent({ runId, program, projectId, agentId: task.agentId, root: ws.project.root, instructions: DIRECTOR_INSTRUCTIONS, message, history, dirs })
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
