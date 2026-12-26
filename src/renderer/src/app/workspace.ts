import type { Waiver } from '../../../shared/physics.js'
import type { SceneFile } from '../../../shared/scene-file.js'
import { PICTURE_SIZES } from '../../../shared/picture.js'
import { REAL_WORLD, type World } from '../../../shared/world.js'
import {
  AVATAR_COLORS,
  FILMING_MAX,
  type Agent,
  type Annotation,
  type AnnotationOn,
  type Asset,
  type Attachment,
  type CrewMember,
  type FreePose,
  type Notification,
  type Generation,
  type Page,
  type Script,
  type Step,
  type Task,
  type WorkspaceRecords,
  type ChatMessage,
} from '../../../shared/workspace/records.js'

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

import { fileOf, isPlace, subjectOf } from '../../../shared/workspace/pictures.js'
import { summaryOf, type Breakdown } from '../../../shared/workspace/breakdown.js'
import type { Answer, AskUser } from '../../../shared/ask-user.js'

export type WorkspaceAction =
  | { type: 'send'; agentId: string; text: string; attachments: Attachment[] }
  // What a coding agent running for one of the project's agents said, and how its task ended.
  | { type: 'agentReply'; agentId: string; taskId: string; text: string }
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
      state: 'done' | 'failed' | 'stopped' | 'cut'
      reportTo?: Task['reportTo']
    }
  // An agent finished work another agent handed it: its reply goes back to that agent to check and carry on.
  | { type: 'reportBack'; from: string; to: NonNullable<Task['reportTo']>; text: string }
  | { type: 'backgroundStarted'; jobId: string; agentId: string; title: string; reportTo?: Task['reportTo']; for?: { scene?: string; scenes: string[] } }
  // What a background job last said and is doing now, shown above the message box.
  | { type: 'backgroundProgress'; jobId: string; said: string; doing: string }
  // A scene's real video an agent put together: the scene's newest finished version.
  | { type: 'addRealVideo'; sceneId: string; url: string | null }
  | { type: 'agentAsk'; agentId: string; taskId: string; callId: string; card: AskUser }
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
  | { type: 'outOfDate'; files: string[]; is: boolean }
  | { type: 'setSteps'; steps: Step[] }
  // The user agrees to a row that waits for them, or says what to change in it.
  | { type: 'answerStep'; title: string; change?: string }
  // Whether the picture is the one every video uses for whom it shows; `name` says whom, for a file without one.
  | { type: 'fileTaken'; from: string; url: string; path?: string; original?: string }
  // Work still waiting that an agent took back as the user asked; who handed it out hears of it.
  | { type: 'withdrawTask'; taskId: string; by: string; said: string }
  | { type: 'undoTask'; taskId: string }
  | { type: 'setUi'; ui: Partial<WorkspaceUi> }
  // The user asks for a version of a scene: the director's to see to, from whatever is still missing.
  | { type: 'generateScene'; sceneId: string }

let counter = 0
const newId = (prefix: string): string => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`
const now = (): string => new Date().toISOString()

export function initialUi(records: WorkspaceRecords): WorkspaceUi {
  const director = byTemplate(records, 'director')
  if (!director) throw new Error('a project always has a director')
  return {
    sceneId: records.scenes[0]?.id ?? null,
    film: false,
    grid: true,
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

// The characters of a text as the user sees them: an emoji with a skin tone, a flag or a family is one.
export const graphemes = (value: string): string[] => [...new Intl.Segmenter().segment(value)].map((g) => g.segment)

export const firstGraphemes = (value: string, count: number): string => graphemes(value).slice(0, count).join('')

// The letter on an avatar: the first character of the agent's name.
export const avatarLetter = (agent: Pick<Agent, 'name'>): string => graphemes(agent.name)[0] ?? '?'

// The colour of an avatar; a picture has none of its own.
export const avatarColor = (agent: Pick<Agent, 'avatar'>): string | undefined =>
  agent.avatar.kind === 'color' ? agent.avatar.value : agent.avatar.kind === 'emoji' ? agent.avatar.color : undefined

// The director every project starts with.
export function newDirector(text: Text): Agent {
  return {
    id: 'director',
    name: text('template.director'),
    avatar: { kind: 'color', value: 'blue' },
    template: 'director',
    description: text('templateDescription.director'),
    addedBy: 'default',
    skills: [],
  }
}

// The crew every project starts with: a director and a filming agent; actors come with the script's characters.
export const startingCrew = (text: Text): Agent[] => [
  newDirector(text),
  {
    id: 'filming',
    name: text('template.filming'),
    avatar: { kind: 'color', value: 'orange' },
    template: 'filming',
    description: text('templateDescription.filming'),
    addedBy: 'default',
    skills: [],
  },
]

export const byTemplate = (ws: Pick<Workspace, 'agents'>, template: Agent['template']): Agent | undefined => ws.agents.find((a) => a.template === template)
export const defaultDirector = (ws: Pick<Workspace, 'agents'>): Agent => byTemplate(ws, 'director')!

// A project made from the home input: the director alone, no scenes, and what the user wrote and attached as the
// first message to the director; attached files also go into the project's asset library.
export function newProjectWorkspace(idea: string, text: Text, files: Attachment[] = []): Workspace {
  const named = idea || (files[0]?.name.replace(/\.[^.]+$/, '') ?? '')
  const short = firstGraphemes(named, 10)
  const title = short === named ? named : `${short}…`
  const made = makeWorkspace(
    {
      project: {
        id: newId('project'),
        title,
        source: 'memory',
        root: null,
        style: '',
        music: '',
        format: { fps: 24, width: 1920, height: 1080, world: REAL_WORLD },
      },
      scenes: [],
      agents: startingCrew(text),
      tasks: [],
      messages: [],
      queue: [],
      annotations: [],
      pages: [],
      steps: [],
      assets: [],
      generations: [],
      outputs: {},
      script: { sections: [{ sceneId: null, blocks: idea ? [{ type: 'action', text: idea }] : [] }] },
      notifications: [],
    },
    text,
  )
  return withFirstMessage(made, idea, files)
}

// What the user wrote and attached on the home page, as the first message to the director; the files also go into the
// project's asset library.
export function withFirstMessage(ws: Workspace, idea: string, files: Attachment[]): Workspace {
  const uploads = files.filter((f) => f.kind !== 'skill')
  const sent = deliver(ws, defaultDirector(ws).id, idea, files)
  return uploads.length > 0 ? workspaceReducer(sent, { type: 'addUploads', files: uploads }) : sent
}

const read = ({ unread: _unread, ...m }: ChatMessage): ChatMessage => m

const isBusy = (ws: Workspace, agentId: string): boolean => ws.tasks.some((t) => t.agentId === agentId && t.status === 'in_progress')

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

// The words of a message as the chat shows them.
const saidOf = (ws: Workspace, text: string, attachments: Attachment[]): string =>
  text.trim() === '' && attachments.length > 0 ? ws.text('chat.filesOnly', { count: attachments.length }) : text

function deliver(ws: Workspace, agentId: string, text: string, attachments: Attachment[]): Workspace {
  const body = saidOf(ws, text, attachments)
  const taskId = newId('t')
  const at = now()
  const task: Task = {
    id: taskId,
    source: 'message',
    assignedBy: 'user',
    agentId,
    content: body,
    status: 'queued',
    undoable: false,
    seen: false,
    needsConfirm: false,
    createdAt: at,
    updatedAt: at,
  }
  const message = { id: newId('m'), agentId, from: 'user' as const, text: body, attachments, taskId, at }
  return { ...ws, messages: [...ws.messages, message], tasks: [...ws.tasks, task] }
}

// The colour of the i-th agent about to join.
const nextColor = (ws: Workspace, i: number): Agent['avatar'] => ({ kind: 'color', value: AVATAR_COLORS[(ws.agents.length + 1 + i) % AVATAR_COLORS.length]! })

// The crew without an agent, with what was still waiting for it; the two the project started with stay.
function withoutAgent(ws: Workspace, agentId: string): Workspace {
  const agent = ws.agents.find((a) => a.id === agentId)
  if (!agent || agent.addedBy === 'default') return ws
  return {
    ...ws,
    agents: ws.agents.filter((a) => a !== agent),
    tasks: ws.tasks.filter((k) => k.agentId !== agentId || k.status !== 'queued'),
    queue: ws.queue.filter((q) => q.agentId !== agentId),
    ...(agent.boundEntityId ? { withoutActor: [...(ws.withoutActor ?? []), agent.boundEntityId] } : {}),
    ui: { ...ws.ui, selectedAgentId: ws.ui.selectedAgentId === agentId ? defaultDirector(ws).id : ws.ui.selectedAgentId },
  }
}

// Why an agent cannot be added or saved as it stands, as a message key; null when it can.
export function agentProblem(ws: Workspace, agent: NewAgent, editing: string | null): string | null {
  const others = ws.agents.filter((a) => a.id !== editing)
  if (agent.boundEntityId && others.some((a) => a.boundEntityId === agent.boundEntityId)) return 'agent.entityTaken'
  if (agent.template === 'filming' && others.filter((a) => a.template === 'filming').length >= FILMING_MAX) return 'agent.tooManyFilming'
  return null
}

const toAgent = (ws: Workspace, agent: NewAgent, id: string, addedBy: Agent['addedBy'], skills: Agent['skills']): Agent => ({
  id,
  name: agent.name.trim() || agent.boundEntityId || ws.text(`template.${agent.template}`),
  avatar: agent.avatar,
  template: agent.template,
  description: agent.description,
  ...(agent.boundEntityId ? { boundEntityId: agent.boundEntityId } : {}),
  addedBy,
  skills,
})

// The agent named after @ in the text: the longest agent name that follows an @, so names with spaces match whole.
export function mentionedAgent(ws: Workspace, text: string, files: Attachment[] = []): Agent | undefined {
  const words = withoutFileNames(text, files)
  return [...ws.agents].sort((a, b) => b.name.length - a.name.length).find((a) => words.includes(`@${a.name}`))
}

// The text with the files named in it blanked out, every other character in its place: "@Lin.png" names a picture,
// not the actor Lin.
export const withoutFileNames = (text: string, files: Attachment[]): string =>
  files.reduce((words, f) => words.replaceAll(`@${f.name}`, (m) => ' '.repeat(m.length)), text)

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

// The crew first, then every actor: actors belong to the film, so they keep their place whichever scene is open.
export const railOf = (ws: Workspace): Agent[] => [...ws.agents.filter((a) => a.template !== 'actor'), ...ws.agents.filter((a) => a.template === 'actor')]

// Whether an actor plays this person of a scene. An actor is bound to its character by name, and the character's entity
// in the scene carries that name; the sample binds by entity id.
export const playsEntity = (agent: Agent, id: string, name: string): boolean =>
  agent.boundEntityId !== undefined && (agent.boundEntityId === id || agent.boundEntityId === name)

// The people and things of a scene as the user knows them: someone an actor plays has the actor's name, as in the list
// of agents.
export const shownNames = (ws: Workspace, entities: SceneFile['entities']): Record<string, string> =>
  Object.fromEntries(Object.entries(entities).map(([id, e]) => [id, ws.agents.find((a) => playsEntity(a, id, e.name))?.name ?? e.name]))

// Whether an actor's character is not in the open scene; false while the scene has no set to tell from.
export function isAway(ws: Workspace, agent: Agent): boolean {
  const entities = ws.scenes.find((s) => s.id === ws.ui.sceneId)?.files?.scene.entities
  return agent.boundEntityId !== undefined && entities !== undefined && !Object.entries(entities).some(([id, e]) => playsEntity(agent, id, e.name))
}

const withSceneFile = (ws: Workspace, sceneId: string, change: (scene: SceneFile) => SceneFile): Workspace => ({
  ...ws,
  scenes: ws.scenes.map((s) => (s.id === sceneId && s.files ? { ...s, files: { ...s.files, scene: change(s.files.scene) } } : s)),
})

// What the main process says of a file of the library. `shows`: who or what it is a picture of, empty for nobody;
// `inUse`: whether it goes into every clip they are in. Left out, both stay as they are.
export interface LibraryFile {
  url: string
  title: string
  shows?: string
  inUse?: boolean
  // The scenes it was made for.
  scenes?: string[]
  // It is the base picture of whom it shows; how they look in it, when that is not as on the base picture.
  base?: true
  state?: string
  // The files of the project that go out of use for it. Left out, the one it takes the place of.
  out?: string[]
}

function putInLibrary(ws: Workspace, { url, title, shows, inUse, scenes, base, state, out }: LibraryFile): Workspace {
  const there = ws.assets.find((a) => a.url === url)
  const before = there?.name
  const name = shows === undefined ? before : shows || undefined
  const moved = name !== before
  const media: Asset['media'] = /\.(mp4|webm|mov)$/i.test(url) ? 'video' : /\.(mp3|wav|m4a)$/i.test(url) ? 'audio' : 'image'
  const {
    name: _before,
    base: _base,
    state: was,
    ...rest
  }: Asset = there ?? {
    id: newId('asset'),
    kind: media === 'video' ? 'video' : media === 'audio' ? 'sound' : 'reference',
    owner: null,
    label: title,
    url,
    media,
    source: 'generated',
    step: 'ready',
    trial: false,
  }
  const described = ws.assets.find((a) => a.url !== url && subjectOf(a) === name)
  const asset: Asset = {
    ...rest,
    ...(scenes ? { scenes } : {}),
    ...(base || (!moved && inUse !== false && there?.base) ? { base: true as const } : {}),
    ...((state ?? (moved ? undefined : was)) ? { state: state ?? was! } : {}),
    ...(name ? { name } : {}),
    ...(moved ? { label: name ? (described?.label ?? name) : title } : {}),
    ...(moved && there?.kind !== 'upload' && media !== 'audio' ? { kind: name && isPlace(ws, name) ? 'location' : 'reference' } : {}),
    step: !name || (inUse ?? (!moved && rest.step === 'ready')) ? 'ready' : 'verifying',
  }
  // The main process says which others go out of use, since it knows what was drawn from what. Without its word, a picture
  // or voice takes the place of the one of the same state; a place has a picture from each side.
  const gone = (a: Asset): boolean =>
    out
      ? !!a.url?.startsWith('forelens-file:') && out.includes(fileOf(a.url))
      : name !== undefined &&
        inUse === true &&
        !isPlace(ws, name) &&
        !!a.url &&
        a.media === media &&
        subjectOf(a) === name &&
        a.state === asset.state &&
        a.base === asset.base
  const others = ws.assets.flatMap((a) => {
    if (a === there || (name !== undefined && media === 'image' && a.source === 'needed' && a.owner === null && subjectOf(a) === name)) return []
    if (!gone(a)) return [a]
    const { base: _was, ...kept } = a
    return [{ ...kept, step: 'verifying' as const }]
  })
  // Whom the file showed until now still needs a picture.
  const left =
    moved && there && before && media === 'image' && !others.some((a) => a.media === 'image' && subjectOf(a) === before)
      ? [
          {
            id: newId('asset'),
            kind: isPlace(ws, before) ? ('location' as const) : ('reference' as const),
            owner: null,
            name: before,
            label: there.label,
            url: null,
            media: 'image' as const,
            source: 'needed' as const,
            step: 'awaiting_confirm' as const,
            trial: false,
          },
        ]
      : []
  return { ...ws, assets: there ? [...ws.assets.flatMap((a) => (a === there ? [asset] : others.filter((o) => o.id === a.id))), ...left] : [...others, asset] }
}

export function workspaceReducer(state: Workspace, action: WorkspaceAction): Workspace {
  const ws: Workspace = { ...state, problem: null }
  switch (action.type) {
    case 'send': {
      if (action.text.trim() === '' && action.attachments.length === 0) return ws
      if (isBusy(ws, action.agentId))
        return { ...ws, queue: [...ws.queue, { id: newId('q'), agentId: action.agentId, text: action.text, attachments: action.attachments }] }
      return deliver(ws, action.agentId, action.text, action.attachments)
    }
    case 'sayNow': {
      const q = ws.queue.find((x) => x.id === action.queueId)
      if (!q) return ws
      return {
        ...ws,
        queue: ws.queue.filter((x) => x !== q),
        messages: [
          ...ws.messages,
          {
            id: q.id,
            agentId: q.agentId,
            from: 'user',
            text: saidOf(ws, q.text, q.attachments),
            attachments: q.attachments,
            taskId: action.taskId,
            unread: true,
            at: now(),
          },
        ],
      }
    }
    case 'messageRead':
      return { ...ws, messages: ws.messages.map((m) => (m.id === action.messageId ? read(m) : m)) }
    case 'sayAgain': {
      const m = ws.messages.find((x) => x.id === action.messageId)
      if (!m) return ws
      const taskId = newId('t')
      const at = now()
      const task: Task = {
        id: taskId,
        source: 'message',
        assignedBy: 'user',
        agentId: m.agentId,
        content: m.text,
        status: 'queued',
        undoable: false,
        seen: false,
        needsConfirm: false,
        createdAt: at,
        updatedAt: at,
      }
      return { ...ws, messages: ws.messages.map((x) => (x === m ? { ...read(m), taskId } : x)), tasks: [...ws.tasks, task] }
    }
    case 'removeQueued':
      return { ...ws, queue: ws.queue.filter((q) => q.id !== action.queueId) }
    case 'addAgent': {
      const problem = agentProblem(ws, action.agent, null)
      if (problem) return { ...ws, problem }
      const agent = toAgent(ws, action.agent, newId('agent'), 'user', [])
      return { ...ws, agents: [...ws.agents, agent], ui: { ...ws.ui, selectedAgentId: agent.id } }
    }
    case 'editAgent': {
      const old = ws.agents.find((a) => a.id === action.agentId)
      if (!old) return ws
      const agent = old.template === 'director' ? { ...action.agent, template: 'director' as const } : action.agent
      const problem = agentProblem(ws, agent, old.id)
      if (problem) return { ...ws, problem }
      return { ...ws, agents: ws.agents.map((a) => (a.id === old.id ? toAgent(ws, agent, old.id, old.addedBy, old.skills) : a)) }
    }
    case 'removeAgent':
      return withoutAgent(ws, action.agentId)
    case 'changeCrew': {
      const left = action.remove.reduce(withoutAgent, ws)
      return { ...left, agents: [...left.agents, ...action.add.map((a, i): Agent => ({ ...a, avatar: nextColor(left, i), skills: [] }))] }
    }
    case 'removeSkill':
      return { ...ws, agents: ws.agents.map((a) => (a.id === action.agentId ? { ...a, skills: a.skills.filter((k) => k.name !== action.name) } : a)) }
    case 'selectAgent': {
      const tab = action.tab ?? ws.ui.agentTab
      // The agent the user leaves was seen as well.
      const { [action.agentId]: _opened, [ws.ui.selectedAgentId]: _left, ...finished } = ws.ui.finished
      const openedDirectorChat = action.agentId === defaultDirector(ws).id && tab === 'chat'
      return { ...ws, notifications: openedDirectorChat ? [] : ws.notifications, ui: { ...ws.ui, selectedAgentId: action.agentId, agentTab: tab, finished } }
    }
    case 'openScene': {
      // A camera view becomes the cut; the free view keeps no pose a note left unused.
      const preview: PreviewView = { kind: ws.ui.preview.kind === 'free' ? 'free' : 'cut' }
      return { ...ws, ui: { ...ws.ui, sceneId: action.sceneId, film: false, preview, pathOpId: null } }
    }
    case 'openFilm':
      return { ...ws, ui: { ...ws.ui, film: true, pathOpId: null } }
    case 'annotate': {
      const agentId = ws.agents.find((a) => a.id === action.to)?.id ?? annotationTarget(ws, action.on, action.text, action.attachments)
      const annotationId = newId('a')
      const taskId = newId('t')
      const at = now()
      const content =
        action.text.trim() === '' && action.attachments.length > 0 ? ws.text('annotation.filesOnly', { count: action.attachments.length }) : action.text
      const task: Task = {
        id: taskId,
        source: 'annotation',
        assignedBy: 'user',
        agentId,
        content,
        status: 'queued',
        undoable: false,
        seen: false,
        needsConfirm: false,
        annotationId,
        createdAt: at,
        updatedAt: at,
        ...('quote' in action.on && action.on.quote ? { quote: action.on.quote } : {}),
      }
      return {
        ...ws,
        annotations: [...ws.annotations, { id: annotationId, on: action.on, text: content, taskId }],
        tasks: [...ws.tasks, task],
        messages: [...ws.messages, { id: newId('m'), agentId, from: 'user', text: content, attachments: action.attachments, taskId, at }],
        ui: { ...ws.ui, selectedAgentId: agentId, agentTab: 'chat', annotating: false },
      }
    }
    case 'showCut':
      return { ...ws, ui: { ...ws.ui, cutBySceneId: { ...ws.ui.cutBySceneId, [action.sceneId]: action.cutId } } }
    case 'setFinalCut':
      return withSceneFile(ws, action.sceneId, (scene) =>
        scene.editVersions.some((v) => v.id === action.cutId) ? { ...scene, finalCutId: action.cutId } : scene,
      )
    case 'addWaiver':
      return withSceneFile(ws, action.sceneId, (scene) => ({ ...scene, waivers: [...scene.waivers, action.waiver] }))
    case 'setSceneFile':
      return withSceneFile(ws, action.sceneId, () => action.file)
    case 'removeWaiver':
      return withSceneFile(ws, action.sceneId, (scene) => ({ ...scene, waivers: scene.waivers.filter((w) => w.id !== action.waiverId) }))
    case 'projectWorld':
      return { ...ws, project: { ...ws.project, format: { ...ws.project.format, world: action.world } } }
    case 'deliverNotification':
      return { ...ws, notifications: [...ws.notifications, action.notification] }
    case 'dismissNotification':
      return { ...ws, notifications: ws.notifications.slice(0, -1) }
    case 'lookedAt':
      return {
        ...ws,
        notifications: ws.notifications.filter((n) => n.id !== action.notificationId),
        tasks: ws.tasks.map((k) => (k.id === action.taskId ? { ...k, seen: true } : k)),
      }
    case 'addUploads': {
      const media = (kind: Attachment['kind']): Asset['media'] => (kind === 'video' || kind === 'audio' || kind === 'model' ? kind : 'image')
      const added = action.files.map((f): Asset => ({
        id: newId('asset'),
        kind: 'upload',
        owner: null,
        label: f.name,
        url: f.url || null,
        media: media(f.kind),
        source: 'user',
        step: 'ready',
        trial: false,
        ...(f.path ? { path: f.path } : {}),
        ...(f.original ? { original: f.original } : {}),
      }))
      return { ...ws, assets: [...ws.assets, ...added] }
    }
    case 'setSteps':
      return { ...ws, steps: action.steps }
    case 'answerStep': {
      const step = ws.steps.find((s) => s.title === action.title && s.state === 'awaiting_user')
      if (!step) return ws
      const { change } = action
      // Pictures a row shows are in use once it is agreed to.
      const shown = change === undefined ? ws.assets.filter((a) => a.name && a.url?.startsWith('forelens-file:') && step.files?.includes(fileOf(a.url))) : []
      const next = shown.reduce((w, a) => putInLibrary(w, { url: a.url!, title: a.label, inUse: true }), ws)
      const steps = ws.steps.map((s) => (s === step ? { ...s, state: change === undefined ? ('done' as const) : ('in_progress' as const) } : s))
      return workspaceReducer(
        { ...next, steps },
        {
          type: 'send',
          agentId: defaultDirector(ws).id,
          text: change === undefined ? ws.text('table.agreed', { title: step.title }) : ws.text('table.toChange', { title: step.title, change }),
          attachments: [],
        },
      )
    }
    case 'addToLibrary':
      return action.files.reduce(putInLibrary, ws)
    case 'outOfDate':
      return {
        ...ws,
        generations: ws.generations.map((g) => {
          if (!g.videoUrl?.startsWith('forelens-file:') || !action.files.includes(fileOf(g.videoUrl)) || !['ready', 'stale'].includes(g.status)) return g
          const { staleReason: _reason, ...rest } = g
          return action.is ? { ...rest, status: 'stale' as const, staleReason: 'lookChanged' as const } : { ...rest, status: 'ready' as const }
        }),
      }
    // A file the user gave is kept in the project now: what pointed at it, by its blob: address or by where it was,
    // points at the kept one. `url`: empty when it could not be kept.
    case 'fileTaken': {
      const { from, url, path, original } = action
      const moved = <T extends { url: string | null; path?: string | undefined }>(a: T): T =>
        a.url === from || a.path === from
          ? { ...a, ...(a.url?.startsWith('blob:') ? { url } : {}), ...(path ? { path } : {}), ...(original ? { original } : {}) }
          : a
      return {
        ...ws,
        messages: ws.messages.map((m) => ({ ...m, attachments: m.attachments.map(moved) })),
        queue: ws.queue.map((q) => ({ ...q, attachments: q.attachments.map(moved) })),
        assets: ws.assets.map((a) => moved(a)).map((a) => (a.url === '' ? { ...a, url: null } : a)),
        agents: ws.agents.map((a) => (a.avatar.kind === 'image' && a.avatar.url === from ? { ...a, avatar: { ...a.avatar, url } } : a)),
      }
    }
    case 'withdrawTask': {
      const task = ws.tasks.find((k) => k.id === action.taskId && k.status === 'queued')
      if (!task) return ws
      const next: Workspace = { ...ws, tasks: ws.tasks.map((k) => (k === task ? { ...k, status: 'stopped', updatedAt: now() } : k)) }
      return task.reportTo && task.reportTo.agentId !== action.by
        ? workspaceReducer(next, { type: 'reportBack', from: task.agentId, to: task.reportTo, text: action.said })
        : next
    }
    case 'agentReply':
      return {
        ...ws,
        messages: [
          ...ws.messages,
          { id: newId('m'), agentId: action.agentId, from: action.agentId, text: action.text, attachments: [], taskId: action.taskId, at: now() },
        ],
      }
    case 'agentStream': {
      const patch = (m: Workspace['messages'][number]): Workspace['messages'][number] => {
        const { tool: _tool, ...rest } = m
        // Its time is that of the last thing written into it: when it is over, that is when it ended.
        return {
          ...rest,
          at: now(),
          text: action.text,
          ...(action.thinking ? { thinking: action.thinking } : {}),
          ...(action.tool ? { tool: action.tool } : {}),
        }
      }
      return ws.messages.some((m) => m.id === action.id)
        ? { ...ws, messages: ws.messages.map((m) => (m.id === action.id ? patch(m) : m)) }
        : {
            ...ws,
            messages: [
              ...ws.messages,
              patch({ id: action.id, agentId: action.agentId, from: action.agentId, text: '', attachments: [], taskId: action.taskId, at: now() }),
            ],
          }
    }
    case 'taskStatus': {
      const agentId = ws.tasks.find((t) => t.id === action.taskId)?.agentId
      const ended = action.status === 'done' || action.status === 'failed' ? action.status : null
      const next = {
        ...ws,
        tasks: ws.tasks.map((t) =>
          t.id === action.taskId ? { ...t, status: action.status, ...(action.result ? { result: action.result } : {}), updatedAt: now() } : t,
        ),
        ...(agentId && ended ? { ui: { ...ws.ui, finished: { ...ws.ui.finished, [agentId]: ended } } } : {}),
      }
      // The turn is over: the first message the user queued for this agent goes out now, the rest after its turn.
      const queued = agentId && !isBusy(next, agentId) ? next.queue.find((q) => q.agentId === agentId) : undefined
      if (queued) return deliver({ ...next, queue: next.queue.filter((q) => q.id !== queued.id) }, queued.agentId, queued.text, queued.attachments)
      return action.status === 'done' ? goOn(next, action.taskId) : next
    }
    case 'agentAsk':
      return {
        ...ws,
        messages: [
          ...ws.messages,
          {
            id: action.callId,
            agentId: action.agentId,
            from: action.agentId,
            text: '',
            attachments: [],
            taskId: action.taskId,
            ask: { callId: action.callId, card: action.card },
            at: now(),
          },
        ],
      }
    case 'agentAnswered':
      return { ...ws, messages: ws.messages.map((m) => (m.ask?.callId === action.callId ? { ...m, ask: { ...m.ask, answers: action.answers } } : m)) }
    case 'answerLate': {
      const { agentId, taskId, ask } = action.message
      const text = ask!
        .answers!.map((a) => `${ask!.card.questions[a.index]!.question}\n→ ${[...a.selected, ...(a.other ? [a.other] : [])].join(' · ')}`)
        .join('\n\n')
      return handOver(ws, agentId, 'user', text, undefined, ws.tasks.find((k) => k.id === taskId)?.reportTo, `${ask!.callId}-answer`)
    }
    case 'loadSceneFiles':
      return { ...ws, scenes: ws.scenes.map((s) => (s.id === action.sceneId ? { ...s, files: action.files } : s)) }
    case 'projectName':
      return { ...ws, project: { ...ws.project, title: action.name } }
    case 'projectWorker':
      return { ...ws, project: { ...ws.project, worker: action.worker } }
    case 'applyBreakdown':
      // It replaces the documents whole, so what the user wrote meanwhile is told first and can be put back.
      return applyBreakdown(ws, action.breakdown)
    case 'assign': {
      const agent = ws.agents.find((a) => a.name === action.agentName)
      if (!agent) return ws
      // What the director hands out comes back to it to check. What is passed on to the director is the director's from
      // then on: it answers to the user, and nothing comes back to who passed it on.
      return handOver(
        ws,
        agent.id,
        action.from,
        action.content,
        undefined,
        agent.template === 'director' ? undefined : { agentId: action.from, brief: action.content, title: action.title },
      )
    }
    case 'addRealVideo': {
      const target = { kind: 'scene' as const, sceneId: action.sceneId }
      // The version the user asked for in the window is waiting for this video.
      const waiting = activeJob(ws, target)
      if (action.url === null) return { ...ws, generations: ws.generations.filter((g) => g !== waiting) }
      const ready = { status: 'ready' as const, videoUrl: action.url }
      if (waiting) return { ...ws, generations: ws.generations.map((g) => (g === waiting ? { ...g, ...ready } : g)) }
      return { ...ws, generations: [...ws.generations, { id: newId('gen'), target, version: nextVersion(ws, target), mode: 'delivery', costUsd: 0, ...ready }] }
    }
    // A generation waited for again after a reopen already has its message.
    case 'backgroundStarted': {
      const id = `job-${action.jobId}`
      const job = { title: action.title, said: '', doing: '', ...action.for, ...(action.reportTo ? { reportTo: action.reportTo } : {}) }
      if (ws.messages.some((m) => m.id === id)) return { ...ws, messages: ws.messages.map((m) => (m.id === id ? { ...m, job } : m)) }
      return {
        ...ws,
        messages: [
          ...ws.messages,
          {
            id,
            agentId: action.agentId,
            from: 'background',
            text: '',
            attachments: [],
            note: ws.text('agent.backgroundStarted', { title: action.title }),
            job,
            at: now(),
          },
        ],
      }
    }
    case 'backgroundProgress':
      return {
        ...ws,
        messages: ws.messages.map((m) => (m.id === `job-${action.jobId}` && m.job ? { ...m, job: { ...m.job, said: action.said, doing: action.doing } } : m)),
      }
    case 'backgroundDone': {
      const messages = ws.messages.map((m) => {
        if (m.id !== `job-${action.jobId}`) return m
        const { job: _over, ...rest } = m
        return rest
      })
      // What a removed agent had running is the director's to look at.
      const agentId = ws.agents.some((a) => a.id === action.agentId) ? action.agentId : defaultDirector(ws).id
      return handOver(
        { ...ws, messages },
        agentId,
        'background',
        action.state === 'stopped' ? ws.text('task.status.stopped') : action.report,
        ws.text(
          ({ done: 'agent.backgroundDone', failed: 'agent.backgroundFailed', stopped: 'agent.backgroundStopped', cut: 'agent.backgroundCut' } as const)[
            action.state
          ],
          { title: action.title },
        ),
        action.reportTo,
        `done-${action.jobId}`,
      )
    }
    case 'reportBack': {
      if (!ws.agents.some((a) => a.id === action.to.agentId)) return ws
      const at = now()
      const taskId = newId('t')
      const task: Task = {
        id: taskId,
        source: 'report',
        assignedBy: action.from,
        agentId: action.to.agentId,
        content: action.to.brief,
        status: 'queued',
        undoable: false,
        seen: false,
        needsConfirm: false,
        createdAt: at,
        updatedAt: at,
      }
      return {
        ...ws,
        tasks: [...ws.tasks, task],
        messages: [...ws.messages, { id: newId('m'), agentId: action.to.agentId, from: action.from, text: action.text, attachments: [], taskId, at }],
      }
    }
    case 'undoTask':
      return { ...ws, tasks: ws.tasks.map((t) => (t.id === action.taskId && t.undoable ? { ...t, status: 'undone', undoable: false } : t)) }
    case 'setUi':
      return { ...ws, ui: { ...ws.ui, ...action.ui } }
    case 'generateScene': {
      const scene = ws.scenes.find((s) => s.id === action.sceneId)
      if (!scene) return ws
      const lead = defaultDirector(ws).id
      const next = handOver(
        ws,
        lead,
        'user',
        ws.text('generation.taskScene', { scene: scene.title, version: nextVersion(ws, { kind: 'scene', sceneId: scene.id }) }),
      )
      return { ...next, ui: { ...next.ui, selectedAgentId: lead, agentTab: 'chat' } }
    }
  }
}

// The director's breakdown becomes the project's scenes, script and the assets still to be made. A scene keeps its id
// and staging when one of the same title is already there; the assets the last breakdown asked for are replaced.
function applyBreakdown(ws: Workspace, b: Breakdown): Workspace {
  // Kept by its place in the project folder, so it is found again after the folder moves.
  const path = b.original?.trim().replaceAll('\\', '/')
  const root = ws.project.root && `${ws.project.root.replaceAll('\\', '/')}/`
  const original = path && root && path.startsWith(root) ? path.slice(root.length) : path?.replace(/^\.\//, '')
  if (original && original !== ws.project.original) ws = { ...ws, project: { ...ws.project, original } }
  if (b.scenes.length === 0) return ws
  // Scenes played in one place share its id, and with it what stands there (world/places).
  const places = new Map(ws.scenes.flatMap((s) => (s.set ? [[s.set.name, s.set.id] as const] : [])))
  const placeId = (name: string): string => places.get(name) ?? places.set(name, newId('set')).get(name)!
  const scenes = b.scenes.map((s, i): Workspace['scenes'][number] => {
    const same = ws.scenes.find((x) => x.title === s.title) ?? (i === 0 && ws.scenes.length === 1 ? ws.scenes[0] : undefined)
    return {
      id: same?.id ?? newId('scene'),
      title: s.title,
      summary: summaryOf(s),
      acting: s.shots.flatMap((shot, n) => (shot.acting ?? []).map((a) => ({ shot: n + 1, ...a }))),
      nobodyIn: s.shots.flatMap((shot, n) => (shot.acting?.length === 0 ? [n + 1] : [])),
      states: s.states ?? same?.states ?? [],
      music: s.music ?? same?.music ?? '',
      light: s.light ?? same?.light ?? '',
      set: s.place ? { id: placeId(s.place), name: s.place } : (same?.set ?? null),
      files: same?.files ?? null,
      lightCues: same?.lightCues ?? [],
    }
  })
  const format = b.format ?? ws.script.format
  const script: Script = {
    ...(format ? { format } : {}),
    sections: b.scenes.map((s, i) => ({
      sceneId: scenes[i]!.id,
      blocks:
        s.script.length > 0
          ? s.script
          : [{ type: 'sceneHeading' as const, text: s.title }, ...(s.summary ? [{ type: 'action' as const, text: s.summary }] : [])],
    })),
  }
  const needed = (kind: Asset['kind'], items: Breakdown['characters']): Asset[] =>
    items
      .filter((it) => !ws.assets.some((a) => a.url && a.media === 'image' && subjectOf(a) === it.name))
      .map((it) => ({
        id: newId('asset'),
        kind,
        owner: null,
        name: it.name,
        label: it.description ? `${it.name}: ${it.description}` : it.name,
        url: null,
        media: 'image',
        source: 'needed',
        step: 'awaiting_confirm',
        trial: false,
      }))
  const assets = [
    ...ws.assets.filter((a) => a.source !== 'needed'),
    ...needed('reference', b.characters),
    ...needed('location', b.places),
    ...needed('reference', b.props),
  ]
  const sceneId = scenes.some((x) => x.id === ws.ui.sceneId) ? ws.ui.sceneId : scenes[0]!.id
  // Every character of the script gets an actor named after it, unless one already plays it or the user had it removed.
  const actors = b.characters
    .filter((c) => !ws.agents.some((a) => a.template === 'actor' && a.boundEntityId === c.name) && !ws.withoutActor?.includes(c.name))
    .map((c, i): Agent => ({
      id: newId('agent'),
      name: c.name,
      avatar: nextColor(ws, i),
      template: 'actor',
      description: ws.text('templateDescription.actor'),
      boundEntityId: c.name,
      addedBy: 'director',
      skills: [],
    }))
  const size = b.aspect && PICTURE_SIZES[b.aspect]
  const project = {
    ...ws.project,
    style: b.style ?? ws.project.style,
    music: b.music ?? ws.project.music,
    ...(size ? { format: { ...ws.project.format, width: size[0], height: size[1] } } : {}),
  }
  return { ...ws, project, scenes, script, assets, agents: [...ws.agents, ...actors], ui: { ...ws.ui, sceneId } }
}

// Rounds in a row the director is sent on without a word from the user, so that agents cannot keep each other busy.
const GO_ON_LIMIT = 5

// A turn ended with rows of the task table open while nobody works and nothing is asked of the user: the director goes
// on by itself. A round that changed nothing in the table is not followed by another.
function goOn(ws: Workspace, endedId: string): Workspace {
  const lead = defaultDirector(ws)
  const ended = ws.tasks.find((k) => k.id === endedId)
  const left = ws.steps.filter((s) => s.state !== 'done').length
  const going = ws.tasks.some(isOpen) || ws.queue.length > 0 || ws.messages.some((m) => m.job || (m.ask && !m.ask.answers))
  // A result nobody waits for ends with the agent that had it made; what an agent talks about with the user does not count.
  // A row that waits for the user has its own buttons.
  if (!ws.steps.some((s) => s.state === 'todo' || s.state === 'in_progress') || going || (ended?.agentId !== lead.id && ended?.assignedBy !== 'background'))
    return ws
  const last = ws.ui.wentOn
  const table = JSON.stringify(ws.steps)
  const said = ws.messages.filter((m) => m.from === 'user' || m.ask).length
  const times = last?.said === said ? last.times + 1 : 1
  if (times > GO_ON_LIMIT || (last?.taskId === endedId && last.table === table)) return ws
  const next = handOver(ws, lead.id, 'background', ws.text('agent.goOn'), ws.text('agent.tableOpen', { count: left }))
  return { ...next, ui: { ...next.ui, wentOn: { taskId: next.tasks.at(-1)!.id, table, said, times } } }
}

// A piece of work for an agent, said to it in its chat: queued as its task so it runs like a message from the user.
function handOver(ws: Workspace, agentId: string, from: string, content: string, note?: string, reportTo?: Task['reportTo'], id = newId('m')): Workspace {
  const at = now()
  const taskId = newId('t')
  const task: Task = {
    id: taskId,
    source: 'delegation',
    assignedBy: from,
    agentId,
    content,
    status: 'queued',
    undoable: false,
    seen: false,
    needsConfirm: false,
    createdAt: at,
    updatedAt: at,
    ...(reportTo ? { reportTo } : {}),
  }
  return {
    ...ws,
    tasks: [...ws.tasks, task],
    messages: [...ws.messages, { id, agentId, from, text: content, attachments: [], taskId, at, ...(note ? { note } : {}) }],
  }
}
