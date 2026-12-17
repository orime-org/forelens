import { useEffect, useRef } from 'react'
import { bridge, type AppSettings } from '../bridge.js'
import type { Translate } from '../i18n.js'
import { BREAKDOWN_FENCE, splitReply } from './breakdown.js'
import type { Workspace, WorkspaceAction } from './workspace.js'

type Program = 'claude' | 'codex'
const PROGRAM: Record<NonNullable<AppSettings['worker']>, Program | null> = { claude: 'claude', chatgpt: 'codex', apiKey: null }

// Whether the agent chosen in settings can work now: installed and signed in on this computer.
export async function workerReady(worker: AppSettings['worker'] | undefined): Promise<boolean> {
  const program = worker ? PROGRAM[worker] : null
  if (!program) return false
  const status = await bridge.agentStatus(program)
  return status.installed && status.loggedIn
}

// What the director's coding agent is told for one turn: who it is, the conversation so far and the user's files.
export function directorPrompt(ws: Pick<Workspace, 'messages' | 'agents'>, agentId: string): string {
  const talk = ws.messages.filter((m) => m.agentId === agentId)
  const files = talk.flatMap((m) => m.attachments)
  const lines = talk.map((m) => `${m.from === 'user' ? 'User' : 'You'}: ${m.text}`)
  return [
    'You are the director agent in ForeLens, a desktop app for film previsualization: scenes are blocked out with white models and camera moves before real video is generated with AI models.',
    'The user is starting a project with you. Read what they wrote and the files they gave you, then reply to them in the language they write in.',
    'Tell them what you understood (the story, the people, what each file is) and how you break it down into scenes, shots, characters, places and props, and ask about anything that is missing. If there is no story yet, write one with them.',
    `Whenever you have a breakdown, or change it, end your reply with the whole of it as JSON in a fenced block marked ${BREAKDOWN_FENCE}; ForeLens reads it into the project's scene list, script and asset library and does not show it in the chat. Write its names and text in the user's language. Shape: {"scenes":[{"title":"","summary":"","place":"","shots":[{"title":"","description":""}],"script":[{"type":"sceneHeading|action|character|dialogue","text":""}]}],"characters":[{"name":"","description":""}],"places":[{"name":"","description":""}],"props":[{"name":"","description":""}],"missing":[""]}`,
    files.length > 0 ? `Files the user gave you:\n${files.map((f) => `- ${f.name}${f.path ? `: ${f.path}` : ' (no local path)'}`).join('\n')}` : 'The user gave you no files.',
    `Conversation so far:\n${lines.join('\n')}`,
  ].join('\n\n')
}

const dirOf = (path: string): string => path.slice(0, path.lastIndexOf('/')) || '/'

// Runs the user's own coding agent for each queued message to an agent in the open project, one run per agent at a time,
// and writes what it says back into that project.
export function useAgentRuns(ws: Workspace | null, dispatchTo: (projectId: string, action: WorkspaceAction) => void, worker: AppSettings['worker'] | undefined, t: Translate): void {
  const running = useRef(new Map<string, { projectId: string; agentId: string; taskId: string }>())

  useEffect(
    () =>
      bridge.onAgentEvent((e) => {
        const run = running.current.get(e.runId)
        if (!run) return
        if (e.kind === 'text') {
          const { text, breakdown } = splitReply(e.text)
          if (text) dispatchTo(run.projectId, { type: 'agentReply', agentId: run.agentId, taskId: run.taskId, text })
          if (breakdown) dispatchTo(run.projectId, { type: 'applyBreakdown', breakdown })
          return
        }
        running.current.delete(e.runId)
        if (e.kind === 'error') dispatchTo(run.projectId, { type: 'agentReply', agentId: run.agentId, taskId: run.taskId, text: t('agent.failed', { message: e.message }) })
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
    running.current.set(runId, { projectId, agentId: task.agentId, taskId: task.id })
    dispatchTo(projectId, { type: 'taskStatus', taskId: task.id, status: 'in_progress' })
    const prompt = directorPrompt(ws, task.agentId)
    const dirs = [...new Set(ws.messages.flatMap((m) => m.attachments).flatMap((a) => (a.path ? [dirOf(a.path)] : [])))]
    void bridge.agentStatus(program).then((status) => {
      if (status.installed && status.loggedIn) return bridge.runAgent(runId, program, projectId, ws.project.root, prompt, dirs)
      running.current.delete(runId)
      fail(t(status.installed ? `agent.notLoggedIn.${program}` : `agent.notInstalled.${program}`))
    })
  }, [ws, worker, dispatchTo, t])
}
