import type { Waiver } from '../../../shared/physics.js'
import type { SceneFile } from '../../../shared/scene-file.js'
import type { World } from '../../../shared/world.js'
import type { SubtitleLine } from '../../../shared/subtitles.js'
import type {
  Agent,
  Annotation,
  AnnotationOn,
  Asset,
  Attachment,
  CrewMember,
  FreePose,
  Notification,
  Generation,
  Page,
  Shown,
  Step,
  Task,
  WorkspaceRecords,
  ChatMessage,
} from '../../../shared/workspace/records.js'
import { subjectOf } from '../../../shared/workspace/pictures.js'
import type { Breakdown } from '../../../shared/workspace/breakdown.js'
import type { Answer, AskUser } from '../../../shared/ask-user.js'
import type { LibraryFile } from './workspace-reducer.js'
import { byTemplate, defaultDirector, mentionedAgent, playsEntity } from './crew.js'

// Looks up interface text; the store writes a few generated sentences (an unnamed agent's name, a files-only message).
export type Text = (key: string, values?: Record<string, string | number>) => string

export type AgentTab = 'chat' | 'tasks' | 'output'
export type Look = 'preview' | 'final'
// The free view can be sent once to a pose (an opened note's); the stage moves there and drops the pose.
export type PreviewView = { kind: 'cut' } | { kind: 'camera'; cameraId: string } | { kind: 'free'; pose?: FreePose }

export interface WorkspaceUi {
  sceneId: string | null
  // The whole-film view shown in place of a scene.
  film: boolean
  // Whether the ground grid shows in the scene preview.
  grid: boolean
  // Whether the subtitles show over the picture.
  subtitles: boolean
  selectedAgentId: string
  // How the last work of an agent ended, until the user opens that agent.
  finished: Record<string, 'done' | 'failed'>
  agentTab: AgentTab
  look: Look
  preview: PreviewView
  cutBySceneId: Record<string, string>
  finalBySceneId: Record<string, string>
  annotating: boolean
  pageId: string | null
  // The walk whose path is drawn on the free view to be dragged.
  pathOpId: string | null
  // The last time ForeLens had the director go on with the task table: how the table stood, how much the user had
  // said by then, and how many times in a row since they last said something.
  wentOn?: { taskId: string; table: string; said: number; times: number }
}

export interface Workspace extends WorkspaceRecords {
  ui: WorkspaceUi
  // What the last action refused, as an interface message key; cleared by the next action.
  problem: string | null
  text: Text
}

export interface NewAgent {
  name: string
  template: Agent['template']
  description: string
  avatar: Agent['avatar']
  boundEntityId?: string
}

export type WorkspaceAction =
  | { type: 'send'; agentId: string; text: string; attachments: Attachment[] }
  // What a coding agent running for one of the project's agents said, and how its task ended.
  | { type: 'agentReply'; agentId: string; taskId?: string; text: string; signIn?: { program: string; taskIds: string[] } }
  // The program that was not signed in is, or another one is picked: all that waited for it begins anew, and the word that it waits goes.
  | { type: 'workAgain' }
  // A reply still being written: the message `id` is made on the first piece and its text replaced as more arrives.
  | { type: 'agentStream'; id: string; agentId: string; taskId: string; text: string; thinking?: { text: string; ms?: number }; tool?: string | null }
  | { type: 'taskStatus'; taskId: string; status: Task['status']; result?: string }
  | { type: 'applyBreakdown'; breakdown: Breakdown }
  // Work the director handed to an agent of the crew, by that agent's name.
  | { type: 'assign'; from: string; agentName: string; title: string; content: string }
  // Work an agent sent to run in the background finished (or failed); it goes back to that agent to check and report.
  | {
      type: 'backgroundDone'
      jobId: string
      agentId: string
      title: string
      report: string
      state: 'done' | 'failed' | 'stopped' | 'cut' | 'said'
      reportTo?: Task['reportTo']
      forAgent?: true
    }
  // An agent finished work another agent handed it: its reply goes back to that agent to check and carry on.
  | { type: 'reportBack'; from: string; to: NonNullable<Task['reportTo']>; text: string }
  | { type: 'backgroundStarted'; jobId: string; agentId: string; title: string; reportTo?: Task['reportTo']; for?: { scene?: string; scenes: string[] } }
  // What a background job last said and is doing now, shown above the message box.
  | { type: 'backgroundProgress'; jobId: string; said: string; doing: string }
  // A scene's real video an agent put together: the scene's newest finished version.
  | { type: 'addRealVideo'; sceneId: string; url: string | null }
  // Lines of a scene's subtitles as the user or an agent wants them; the other lines stay.
  | { type: 'writeSubtitles'; sceneId: string; lines: SubtitleLine[] }
  | { type: 'agentAsk'; agentId: string; taskId?: string; callId: string; card: AskUser }
  | { type: 'agentAnswered'; callId: string; answers: Answer }
  // Nobody was waiting for the answer to a card any more: it goes to the agent as a message.
  | { type: 'answerLate'; message: ChatMessage }
  | { type: 'loadSceneFiles'; sceneId: string; files: NonNullable<Workspace['scenes'][number]['files']> }
  | { type: 'projectName'; name: string }
  | { type: 'projectWorker'; worker: NonNullable<Workspace['project']['worker']> }
  | { type: 'removeQueued'; queueId: string }
  // A waiting message goes to the agent in the middle of its turn, the one of `taskId`.
  | { type: 'sayNow'; queueId: string; taskId: string }
  | { type: 'messageRead'; messageId: string }
  // A message said in the middle of a turn that ended before the agent read it: it gets a turn of its own.
  | { type: 'sayAgain'; messageId: string }
  | { type: 'addAgent'; agent: NewAgent }
  | { type: 'editAgent'; agentId: string; agent: NewAgent }
  | { type: 'changeCrew'; add: CrewMember[]; remove: string[] }
  | { type: 'removeAgent'; agentId: string }
  | { type: 'removeSkill'; agentId: string; name: string }
  | { type: 'selectAgent'; agentId: string; tab?: AgentTab }
  | { type: 'openScene'; sceneId: string }
  | { type: 'openFilm' }
  | { type: 'annotate'; on: AnnotationOn; to?: string; text: string; attachments: Attachment[] }
  | { type: 'showCut'; sceneId: string; cutId: string }
  | { type: 'setFinalCut'; sceneId: string; cutId: string }
  | { type: 'addWaiver'; sceneId: string; waiver: Waiver }
  | { type: 'removeWaiver'; sceneId: string; waiverId: string }
  // A scene file with an action changed, already accepted by the reader's rules (editTracks).
  | { type: 'setSceneFile'; sceneId: string; file: SceneFile }
  | { type: 'projectWorld'; world: World }
  | { type: 'deliverNotification'; notification: Notification }
  | { type: 'dismissNotification' }
  | { type: 'lookedAt'; notificationId?: string; taskId?: string }
  | { type: 'addUploads'; files: Attachment[] }
  // Files made in the project; one that is there already takes on only what is said about it.
  | { type: 'addToLibrary'; files: LibraryFile[] }
  // Something these files of the project were made from is no longer in use, or the user takes them as they are.
  | { type: 'outOfDate'; files: string[]; is: boolean; rows: Step[] }
  | { type: 'setSteps'; steps: Step[] }
  | { type: 'stepChecked'; title: string; holds: boolean }
  // The user agrees to a row that waits for them, or says what to change in it.
  // `change`: what is to change; empty when the user turned it down without words of their own.
  | { type: 'answerStep'; title: string; change?: string }
  // Whether the picture is the one every video uses for whom it shows; `name` says whom, for a file without one.
  | { type: 'fileTaken'; from: string; url: string; path?: string; original?: string }
  // Work still waiting that an agent took back as the user asked; who handed it out hears of it.
  | { type: 'withdrawTask'; taskId: string; by: string; said: string }
  | { type: 'undoTask'; taskId: string }
  | { type: 'setUi'; ui: Partial<WorkspaceUi> }
  // The user asks for a version of a scene: the director's to see to, from whatever is still missing.
  | { type: 'generateScene'; sceneId: string }

export function initialUi(records: WorkspaceRecords): WorkspaceUi {
  const director = byTemplate(records, 'director')
  if (!director) throw new Error('a project always has a director')
  return {
    sceneId: records.scenes[0]?.id ?? null,
    film: false,
    grid: true,
    subtitles: true,
    selectedAgentId: director.id,
    finished: {},
    agentTab: 'chat',
    look: 'preview',
    preview: { kind: 'cut' },
    cutBySceneId: {},
    finalBySceneId: {},
    annotating: false,
    pageId: null,
    pathOpId: null,
  }
}

export function makeWorkspace(records: WorkspaceRecords, text: Text): Workspace {
  return { ...records, ui: initialUi(records), problem: null, text }
}

export const isBusy = (ws: Workspace, agentId: string): boolean => ws.tasks.some((t) => t.agentId === agentId && t.status === 'in_progress')

// Whether a question the agent put on a card has no answer yet, however long ago it was asked and whatever was said since.
export const isAsking = (ws: Workspace, agentId: string): boolean =>
  (agentId === defaultDirector(ws).id && ws.steps.some((s) => s.state === 'awaiting_user')) ||
  ws.messages.some((m) => m.agentId === agentId && m.ask && !m.ask.answers)

// The work an agent handed to others that has not come back to it: who does it, its name and what they are doing now.
export interface HandedOut {
  agentId: string
  brief: string
  title: string
  asking: boolean
  doing: string
  tool: string | null
}
export function handedOut(ws: Workspace, from: string): HandedOut[] {
  const out = new Map<string, HandedOut>()
  for (const k of ws.tasks) {
    const { agentId } = k
    const key = `${agentId}\n${k.reportTo?.brief}`
    if (k.reportTo?.agentId !== from || out.has(key)) continue
    const same = ws.tasks.filter((x) => x.agentId === agentId && x.reportTo?.agentId === from && x.reportTo.brief === k.reportTo!.brief)
    const back = ws.tasks.some((x) => x.source === 'report' && x.agentId === from && x.assignedBy === agentId && x.content === k.reportTo!.brief)
    // Work sent to the background, or waiting for the user to confirm it, goes on after the task that started it is done.
    // Only what belongs to this piece counts: the agent may be at another one while this was given up long ago.
    const ofThis = (to: Task['reportTo']): boolean => to?.agentId === from && to.brief === k.reportTo!.brief
    const jobs = ws.messages.flatMap((m) => (m.agentId === agentId && m.job && ofThis(m.job.reportTo) ? [m.job] : []))
    const asking = ws.messages.some((m) => m.agentId === agentId && m.ask && !m.ask.answers && same.some((x) => x.id === m.taskId))
    if (!same.some(isOpen) && (back || (jobs.length === 0 && (!asking || same.every((x) => x.status === 'stopped'))))) continue
    const job = jobs.at(-1)
    const tool = ws.messages.findLast((m) => m.agentId === agentId && m.tool && same.some((x) => x.id === m.taskId && x.status === 'in_progress'))?.tool ?? null
    out.set(key, {
      agentId,
      brief: k.reportTo.brief,
      title: k.reportTo.title ?? k.content,
      asking,
      doing: job ? [job.title, job.doing || job.said].filter(Boolean).join(' · ') : '',
      tool,
    })
  }
  return [...out.values()]
}

// A reply that ended, or that the user spoke into, before a word of it was written: the chat does not show it.
export const isBlank = (m: ChatMessage): boolean =>
  m.from === m.agentId && !m.text && !m.thinking && !m.ask && !m.note && !m.job && !m.action && m.attachments.length === 0

// Where a piece of work begins and ends in an agent's chat, by message. It begins with what the user or another agent
// asks for, and goes on through every reply, background job and report, to the reply after which nothing of it is left
// to do: no job still running, no work handed out that has not come back, no question without an answer.
export function workBounds(ws: Workspace, agentId: string): Map<string, 'asked' | 'done'> {
  const said = ws.messages.filter((m) => m.agentId === agentId && !isBlank(m))
  const tasks = new Map(ws.tasks.map((k) => [k.id, k]))
  const place = new Map(said.map((m, i) => [m.id, i]))
  const out = new Set(handedOut(ws, agentId).map((h) => `${h.agentId}\n${h.brief}`))
  const handouts = ws.tasks
    .filter((k) => k.reportTo?.agentId === agentId)
    .map((k) => ({
      from: k.createdAt,
      to:
        ws.tasks.find(
          (x) => x.source === 'report' && x.agentId === agentId && x.assignedBy === k.agentId && x.content === k.reportTo!.brief && x.createdAt >= k.createdAt,
        )?.createdAt ?? (out.has(`${k.agentId}\n${k.reportTo!.brief}`) ? '~' : ''),
    }))
  const bounds = new Map<string, 'asked' | 'done'>()
  let going = new Set<string | undefined>()
  let open: ChatMessage[] = []
  // `next`: where the following piece of work begins; the end of the chat for the last one.
  const end = (next: number): void => {
    const last = said.slice(0, next).findLast((m) => !m.ask)
    const before = said[next]?.at ?? '~'
    if (last?.from !== agentId || tasks.get(last.taskId ?? '')?.status !== 'done') return
    open = open.filter((m) => m.job || (m.ask ? !m.ask.answers : (place.get(m.id.replace(/^job-/, 'done-')) ?? -1) >= next))
    if (open.length === 0 && !handouts.some((h) => h.from < before && h.to >= before)) bounds.set(last.id, 'done')
  }
  said.forEach((m, i) => {
    // What is said into a turn, and an answer to an earlier question, belong to the work that is going on.
    if (m.from !== agentId && m.from !== 'background' && tasks.get(m.taskId ?? '')?.source !== 'report' && !going.has(m.taskId) && !m.id.endsWith('-answer')) {
      end(i)
      going = new Set()
      bounds.set(m.id, 'asked')
    }
    going.add(m.taskId)
    if (m.ask || m.id.startsWith('job-')) open.push(m)
  })
  end(said.length)
  return bounds
}

export const isOpen = (task: Task): boolean => !['done', 'failed', 'undone', 'stopped'].includes(task.status)

// Every file the user has given in this project, the newest first, each once.
export function givenFiles(ws: Workspace): Attachment[] {
  const said = ws.messages.filter((m) => m.from === 'user').flatMap((m) => m.attachments)
  const added = ws.assets
    .filter((a) => a.kind === 'upload' && a.source === 'user')
    .map((a): Attachment => ({
      id: a.id,
      name: a.label,
      kind: a.url ? a.media : 'file',
      url: a.url ?? '',
      ...(a.path ? { path: a.path } : {}),
      ...(a.original ? { original: a.original } : {}),
    }))
  const seen = new Set<string>()
  return [...said.reverse(), ...added.reverse()].filter((f) => {
    const key = f.url || (f.path ?? f.id)
    return !seen.has(key) && seen.add(key)
  })
}

// Who an annotation goes to: the agent named with @ in the text, else the director, who knows what each agent is
// responsible for and hands it on.
export function annotationTarget(ws: Workspace, _on: Partial<AnnotationOn> & { kind: AnnotationOn['kind'] }, text: string, files: Attachment[] = []): string {
  return (mentionedAgent(ws, text, files) ?? defaultDirector(ws)).id
}

// How a pin looks: the number of the note, counted over the project as every list of notes counts it, and whether it has
// been seen to.
export function pinOf(ws: Workspace, annotation: Annotation): { annotation: Annotation; number: number; done: boolean } {
  return {
    annotation,
    number: ws.annotations.findIndex((a) => a.id === annotation.id) + 1,
    done: ws.tasks.find((k) => k.id === annotation.taskId)?.status === 'done',
  }
}

// A scene's finished versions that have a video, newest first.
export function sceneVersions(ws: Workspace, sceneId: string): Generation[] {
  return ws.generations.filter((g) => g.target.kind === 'scene' && g.target.sceneId === sceneId && g.videoUrl).sort((a, b) => b.version - a.version)
}

// The version a scene uses: the newest ready delivery, else the newest delivery. A trial never goes into the film
// (product doc 1.8).
export function versionInUse(ws: Workspace, sceneId: string): Generation | null {
  const delivered = sceneVersions(ws, sceneId).filter((g) => g.mode === 'delivery')
  return delivered.find((g) => g.status === 'ready') ?? delivered[0] ?? null
}

// The finished version on screen for a scene. The one picked stays picked while the user moves around the film.
export const versionShown = (ws: Workspace, sceneId: string): Generation | null =>
  sceneVersions(ws, sceneId).find((g) => g.id === ws.ui.finalBySceneId[sceneId]) ?? versionInUse(ws, sceneId)

// The whole film can be watched once every scene has its finished video.
export const filmReady = (ws: Workspace): boolean => ws.scenes.length > 0 && ws.scenes.every((s) => versionInUse(ws, s.id))

// What a row that waits for the user has to be looked at. A row from before the director named it waits for the film
// once there is one, else for the script.
export const shownFor = (ws: Workspace, step: Step): Shown[] => step.shows ?? (step.files?.length ? [] : filmReady(ws) ? ['film'] : ['script'])

const sameTarget = (a: Generation['target'], b: Generation['target']): boolean =>
  a.kind === b.kind && (a.kind === 'music' || a.sceneId === (b as { sceneId: string }).sceneId)

// The version of a scene being generated: its number and whether it is only being checked. An agent's generation is
// known by its job, the sample's by the version it stands for.
export function sceneJob(ws: Workspace, sceneId: string): { version: number; verifying: boolean } | null {
  const target = { kind: 'scene' as const, sceneId }
  const waiting = activeJob(ws, target)
  if (waiting) return { version: waiting.version, verifying: waiting.status === 'verifying' }
  return ws.messages.some((m) => m.job?.scene === sceneId) ? { version: nextVersion(ws, target), verifying: false } : null
}

// The generation still running for a scene or the music, including the director's check of it.
export function activeJob(ws: Workspace, target: Generation['target']): Generation | null {
  return ws.generations.find((g) => sameTarget(g.target, target) && (g.status === 'generating' || g.status === 'verifying')) ?? null
}

export function nextVersion(ws: Workspace, target: Generation['target']): number {
  return ws.generations.filter((g) => sameTarget(g.target, target)).reduce((n, g) => Math.max(n, g.version), 0) + 1
}

// Who or what a file of the library shows, under the name the user knows them by; null for a file that shows nobody.
export const pictured = (ws: Workspace, a: Asset): string | null =>
  subjectOf(a) ?? (a.owner !== null && (a.kind === 'reference' || a.kind === 'location') ? nameOf(ws, a.owner) : null)

// The edit version shown for a scene: the one picked in this window, else the final cut.
export function shownCutId(ws: Workspace, sceneId: string): string | undefined {
  return ws.ui.cutBySceneId[sceneId] ?? ws.scenes.find((s) => s.id === sceneId)?.files?.scene.finalCutId
}

// The page a task produced, if it produced one.
export function resultPage(ws: Workspace, task: Task): Page | null {
  return ws.pages.find((p) => p.taskId === task.id) ?? null
}

// What an id is called on screen: an entity or a set by its name, an agent by its name, anything else as it is.
export function nameOf(ws: Workspace, id: string): string {
  for (const s of ws.scenes) {
    const entity = s.files?.scene.entities[id]
    if (entity) return ws.agents.find((a) => playsEntity(a, id, entity.name))?.name ?? entity.name
    if (s.set?.id === id) return s.set.name
  }
  return ws.agents.find((a) => a.id === id)?.name ?? id
}
