import {
  CREW_TEMPLATES,
  type Agent,
  type AnnotationOn,
  type Attachment,
  type Notification,
  type Generation,
  type Page,
  type ProjectSettings,
  type Task,
  type WorkspaceRecords,
} from '../../../shared/workspace/records.js'

// Looks up interface text; the store writes a few generated sentences (an unnamed agent's name, a files-only message).
export type Text = (key: string, values?: Record<string, string | number>) => string

export type AgentTab = 'chat' | 'tasks' | 'output'
export type Look = 'preview' | 'final'
export type PreviewView = { kind: 'cut' } | { kind: 'camera'; cameraId: string } | { kind: 'free' }

export interface WorkspaceUi {
  sceneId: string | null
  // The whole-film view shown in place of a scene.
  film: boolean
  selectedAgentId: string
  agentTab: AgentTab
  look: Look
  preview: PreviewView
  cutBySceneId: Record<string, string>
  finalBySceneId: Record<string, string>
  annotating: boolean
  pageId: string | null
}

export interface Workspace extends WorkspaceRecords {
  ui: WorkspaceUi
  // What the last action refused, as an interface message key; cleared by the next action.
  problem: string | null
  // Text and files put back into the input box by withdrawing a queued message.
  draft: { agentId: string; text: string; attachments: Attachment[] } | null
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
  | { type: 'sendNow'; queueId: string }
  | { type: 'withdraw'; queueId: string }
  | { type: 'removeQueued'; queueId: string }
  | { type: 'addAgent'; agent: NewAgent }
  | { type: 'editAgent'; agentId: string; agent: NewAgent }
  | { type: 'removeAgent'; agentId: string }
  | { type: 'removeSkill'; agentId: string; name: string }
  | { type: 'selectAgent'; agentId: string; tab?: AgentTab }
  | { type: 'openScene'; sceneId: string }
  | { type: 'openFilm' }
  | { type: 'annotate'; on: AnnotationOn; text: string; attachments: Attachment[]; agentId?: string }
  | { type: 'showCut'; sceneId: string; cutId: string }
  | { type: 'setFinalCut'; sceneId: string; cutId: string }
  | { type: 'deliverNotification'; notification: Notification }
  | { type: 'dismissNotification' }
  | { type: 'projectSettings'; settings: ProjectSettings }
  | { type: 'keepTrial'; assetId: string }
  | { type: 'deleteTask'; taskId: string }
  | { type: 'undoTask'; taskId: string }
  | { type: 'setUi'; ui: Partial<WorkspaceUi> }
  | { type: 'editScript'; script: WorkspaceRecords['script'] }
  | { type: 'confirmGeneration'; target: Generation['target']; mode: Generation['mode']; costUsd: number }
  | { type: 'confirmReferences'; costUsd: number }

let counter = 0
const newId = (prefix: string): string => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`
const now = (): string => new Date().toISOString()

export function initialUi(records: WorkspaceRecords): WorkspaceUi {
  const director = records.agents.find((a) => a.template === 'director')
  if (!director) throw new Error('a project always has a director')
  return {
    sceneId: records.scenes[0]?.id ?? null,
    film: false,
    selectedAgentId: director.id,
    agentTab: 'chat',
    look: 'preview',
    preview: { kind: 'cut' },
    cutBySceneId: {},
    finalBySceneId: {},
    annotating: false,
    pageId: null,
  }
}

export function makeWorkspace(records: WorkspaceRecords, text: Text): Workspace {
  return { ...records, ui: initialUi(records), problem: null, draft: null, text }
}

// A project made from one sentence on the home page: the director alone, no scenes, the sentence as its first message.
export function newProjectWorkspace(idea: string, text: Text): Workspace {
  const director: Agent = {
    id: 'director',
    name: text('template.director'),
    avatar: { kind: 'color', value: 'blue' },
    template: 'director',
    description: text('templateDescription.director'),
    addedBy: 'default',
    skills: [],
  }
  const title = idea.length > 10 ? `${idea.slice(0, 10)}…` : idea
  const at = now()
  return makeWorkspace(
    {
      project: { id: newId('project'), title, source: 'memory', root: null, settings: { directGeneration: false, trialAllowanceUsd: 0 }, style: '', format: { fps: 24, width: 1920, height: 1080 } },
      scenes: [],
      agents: [director],
      tasks: [],
      messages: [{ id: newId('m'), agentId: director.id, from: 'user', text: idea, attachments: [], at }],
      queue: [],
      annotations: [],
      pages: [],
      assets: [],
      generations: [],
      outputs: {},
      script: { sections: [{ sceneId: null, blocks: [{ type: 'action', text: idea }] }] },
      notifications: [],
      spentUsd: { trial: 0, delivery: 0 },
    },
    text,
  )
}

const isBusy = (ws: Workspace, agentId: string): boolean => ws.tasks.some((t) => t.agentId === agentId && t.status === 'in_progress')

const director = (ws: Workspace): Agent => ws.agents.find((a) => a.template === 'director')!

function deliver(ws: Workspace, agentId: string, text: string, attachments: Attachment[], insertedIntoTurn = false): Workspace {
  const body = text.trim() === '' && attachments.length > 0 ? ws.text('chat.filesOnly', { count: attachments.length }) : text
  const taskId = newId('t')
  const at = now()
  const task: Task = { id: taskId, source: 'message', assignedBy: 'user', agentId, content: body, status: 'queued', undoable: false, seen: false, needsConfirm: false, createdAt: at, updatedAt: at }
  const message = { id: newId('m'), agentId, from: 'user' as const, text: body, attachments, taskId, at, ...(insertedIntoTurn ? { insertedIntoTurn: true } : {}) }
  return { ...ws, messages: [...ws.messages, message], tasks: [...ws.tasks, task] }
}

// Why an agent cannot be added or saved as it stands, as a message key; null when it can.
export function agentProblem(ws: Workspace, agent: NewAgent, editing: string | null): string | null {
  const others = ws.agents.filter((a) => a.id !== editing)
  if ((CREW_TEMPLATES as readonly string[]).includes(agent.template) && others.some((a) => a.template === agent.template)) return 'agent.templateTaken'
  if (agent.boundEntityId && others.some((a) => a.boundEntityId === agent.boundEntityId)) return 'agent.entityTaken'
  return null
}

const toAgent = (ws: Workspace, agent: NewAgent, id: string, addedBy: Agent['addedBy'], skills: Agent['skills']): Agent => ({
  id,
  name: agent.name.trim() || ws.text(`template.${agent.template}`),
  avatar: agent.avatar,
  template: agent.template,
  description: agent.description,
  ...(agent.boundEntityId ? { boundEntityId: agent.boundEntityId } : {}),
  addedBy,
  skills,
})

// Who an annotation goes to: the first agent named with @ in the text; on a finished video, the director; otherwise
// the agent bound to the thing pointed at, and for anything else in the picture, the location agent.
export function annotationTarget(ws: Workspace, on: { kind: AnnotationOn['kind']; look?: Look; entityId?: string | null; agentId?: string }, text: string): string {
  const mention = /@(\S+)/.exec(text)?.[1]
  if (mention) {
    const named = ws.agents.find((a) => a.name === mention)
    if (named) return named.id
  }
  if (on.agentId) return on.agentId
  if (on.kind === 'picture') {
    if (on.look === 'final') return director(ws).id
    const bound = on.entityId ? ws.agents.find((a) => a.boundEntityId === on.entityId) : undefined
    if (bound) return bound.id
    return (ws.agents.find((a) => a.template === 'location') ?? director(ws)).id
  }
  return director(ws).id
}

// The avatar rail: the crew first, then the location, actor, prop and camera agents of the current scene.
// A scene's finished versions that have a video, newest first.
export function sceneVersions(ws: Workspace, sceneId: string): Generation[] {
  return ws.generations.filter((g) => g.target.kind === 'scene' && g.target.sceneId === sceneId && g.videoUrl).sort((a, b) => b.version - a.version)
}

// The version a scene uses: the newest ready one, else the newest there is.
export function versionInUse(ws: Workspace, sceneId: string): Generation | null {
  const versions = sceneVersions(ws, sceneId)
  return versions.find((g) => g.status === 'ready') ?? versions[0] ?? null
}

// The page a task produced, if it produced one.
export function resultPage(ws: Workspace, task: Task): Page | null {
  return ws.pages.find((p) => p.taskId === task.id) ?? null
}

// What an agent is bound to, as the user calls it: an entity by its name, a set by the location agent that keeps it.
export function boundName(ws: Workspace, id: string): string {
  for (const s of ws.scenes) {
    const entity = s.files?.scene.entities[id]
    if (entity) return entity.name
  }
  if (ws.scenes.some((s) => s.setId === id)) return ws.agents.find((a) => a.template === 'location' && a.boundEntityId === id)?.name ?? id
  return id
}

export function railOf(ws: Workspace): Agent[] {
  const crew = ws.agents.filter((a) => a.boundEntityId === undefined)
  const current = ws.scenes.find((s) => s.id === ws.ui.sceneId)
  const scene = current?.files?.scene
  if (!current || !scene) return crew
  const inScene = new Set<string>([...Object.keys(scene.entities), ...scene.cameras.map((c) => c.id), ...(current.setId ? [current.setId] : [])])
  return [...crew, ...ws.agents.filter((a) => a.boundEntityId !== undefined && inScene.has(a.boundEntityId))]
}

export function workspaceReducer(state: Workspace, action: WorkspaceAction): Workspace {
  const ws: Workspace = { ...state, problem: null }
  switch (action.type) {
    case 'send': {
      if (action.text.trim() === '' && action.attachments.length === 0) return ws
      const cleared = { ...ws, draft: null }
      if (isBusy(ws, action.agentId)) return { ...cleared, queue: [...ws.queue, { id: newId('q'), agentId: action.agentId, text: action.text, attachments: action.attachments }] }
      return deliver(cleared, action.agentId, action.text, action.attachments)
    }
    case 'sendNow': {
      const queued = ws.queue.find((q) => q.id === action.queueId)
      if (!queued) return ws
      return deliver({ ...ws, queue: ws.queue.filter((q) => q.id !== queued.id) }, queued.agentId, queued.text, queued.attachments, true)
    }
    case 'withdraw': {
      const queued = ws.queue.find((q) => q.id === action.queueId)
      if (!queued) return ws
      return { ...ws, queue: ws.queue.filter((q) => q.id !== queued.id), draft: { agentId: queued.agentId, text: queued.text, attachments: queued.attachments } }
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
    case 'removeAgent': {
      const agent = ws.agents.find((a) => a.id === action.agentId)
      if (!agent || agent.template === 'director') return ws
      const selected = ws.ui.selectedAgentId === agent.id ? director(ws).id : ws.ui.selectedAgentId
      return { ...ws, agents: ws.agents.filter((a) => a.id !== agent.id), ui: { ...ws.ui, selectedAgentId: selected } }
    }
    case 'removeSkill':
      return { ...ws, agents: ws.agents.map((a) => (a.id === action.agentId ? { ...a, skills: a.skills.filter((k) => k.name !== action.name) } : a)) }
    case 'selectAgent': {
      const tab = action.tab ?? ws.ui.agentTab
      const openedDirectorChat = action.agentId === director(ws).id && tab === 'chat'
      return { ...ws, notifications: openedDirectorChat ? [] : ws.notifications, ui: { ...ws.ui, selectedAgentId: action.agentId, agentTab: tab } }
    }
    case 'openScene': {
      const preview = ws.ui.preview.kind === 'camera' ? { kind: 'cut' as const } : ws.ui.preview
      return { ...ws, ui: { ...ws.ui, sceneId: action.sceneId, film: false, preview } }
    }
    case 'openFilm':
      return { ...ws, ui: { ...ws.ui, film: true } }
    case 'annotate': {
      const agentId = annotationTarget(ws, { ...action.on, ...(action.agentId ? { agentId: action.agentId } : {}) }, action.text)
      const annotationId = newId('a')
      const taskId = newId('t')
      const at = now()
      const content = action.text.trim() === '' && action.attachments.length > 0 ? ws.text('annotation.filesOnly', { count: action.attachments.length }) : action.text
      const task: Task = { id: taskId, source: 'annotation', assignedBy: 'user', agentId, content, status: 'queued', undoable: false, seen: false, needsConfirm: false, annotationId, createdAt: at, updatedAt: at, ...(action.on.kind === 'script' ? { quote: action.on.quote } : {}) }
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
      return {
        ...ws,
        scenes: ws.scenes.map((s) => (s.id === action.sceneId && s.files && s.files.scene.editVersions.some((v) => v.id === action.cutId) ? { ...s, files: { ...s.files, scene: { ...s.files.scene, finalCutId: action.cutId } } } : s)),
      }
    case 'deliverNotification':
      return { ...ws, notifications: [...ws.notifications, action.notification] }
    case 'dismissNotification':
      return { ...ws, notifications: ws.notifications.slice(0, -1) }
    case 'projectSettings':
      return { ...ws, project: { ...ws.project, settings: action.settings } }
    case 'keepTrial':
      return { ...ws, assets: ws.assets.map((a) => (a.id === action.assetId ? { ...a, trial: false } : a)) }
    case 'deleteTask':
      return { ...ws, tasks: ws.tasks.filter((t) => t.id !== action.taskId) }
    case 'undoTask':
      return { ...ws, tasks: ws.tasks.map((t) => (t.id === action.taskId && t.undoable ? { ...t, status: 'undone', undoable: false } : t)) }
    case 'setUi':
      return { ...ws, ui: { ...ws.ui, ...action.ui } }
    case 'editScript':
      return { ...ws, script: action.script }
    case 'confirmReferences':
      return {
        ...ws,
        assets: ws.assets.map((a) => (a.step === 'awaiting_confirm' ? { ...a, step: 'generating' } : a)),
        spentUsd: { ...ws.spentUsd, delivery: ws.spentUsd.delivery + action.costUsd },
      }
    case 'confirmGeneration': {
      const same = ws.generations.filter((g) => JSON.stringify(g.target) === JSON.stringify(action.target))
      const version = same.reduce((n, g) => Math.max(n, g.version), 0) + 1
      const at = now()
      const aigc = ws.agents.find((a) => a.template === 'aigc') ?? director(ws)
      const scene = action.target.kind === 'scene' ? ws.scenes.find((s) => s.id === (action.target as { sceneId: string }).sceneId)?.title : null
      const task: Task = { id: newId('t'), source: 'delegation', assignedBy: 'user', agentId: aigc.id, content: scene ? ws.text('generation.taskScene', { scene, version }) : ws.text('generation.taskMusic', { version }), status: 'queued', undoable: false, seen: false, needsConfirm: false, createdAt: at, updatedAt: at }
      return {
        ...ws,
        generations: [...ws.generations, { id: newId('gen'), target: action.target, version, status: 'generating', mode: action.mode, costUsd: action.costUsd, videoUrl: null }],
        tasks: [...ws.tasks, task],
        spentUsd: { ...ws.spentUsd, [action.mode === 'trial' ? 'trial' : 'delivery']: ws.spentUsd[action.mode === 'trial' ? 'trial' : 'delivery'] + action.costUsd },
        ui: { ...ws.ui, look: action.target.kind === 'scene' ? 'final' : ws.ui.look },
      }
    }
  }
}
