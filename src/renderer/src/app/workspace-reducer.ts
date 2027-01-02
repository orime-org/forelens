import type { SceneFile } from '../../../shared/scene-file.js'
import { PICTURE_SIZES } from '../../../shared/picture.js'
import { REAL_WORLD } from '../../../shared/world.js'
import {
  AVATAR_COLORS,
  withRemakes,
  type Agent,
  type Asset,
  type Attachment,
  type Script,
  type Task,
  type ChatMessage,
} from '../../../shared/workspace/records.js'
import { fileOf, isPlace, subjectOf } from '../../../shared/workspace/pictures.js'
import { listedScenes, standsOf, summaryOf, type Breakdown } from '../../../shared/workspace/breakdown.js'
import { numbered } from '../../../shared/workspace/things.js'
import {
  type Text,
  type Workspace,
  makeWorkspace,
  type NewAgent,
  type WorkspaceAction,
  isBusy,
  type PreviewView,
  annotationTarget,
  activeJob,
  nextVersion,
  isOpen,
} from './workspace.js'
import { firstGraphemes, startingCrew, defaultDirector, agentProblem } from './crew.js'

let counter = 0
const newId = (prefix: string): string => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`
const now = (): string => new Date().toISOString()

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

// The crew without an agent, with what was still waiting for it; those the project started with stay.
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
    case 'stepChecked':
      return {
        ...ws,
        steps: ws.steps.map((s) =>
          s.state !== 'checking' || s.title !== action.title ? s : action.holds ? { ...s, state: 'done', checked: true } : { ...s, state: 'in_progress' },
        ),
      }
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
          text:
            change === undefined
              ? ws.text(step.shows?.includes('film') ? 'table.agreedFilm' : 'table.agreed', { title: step.title })
              : change
                ? ws.text('table.toChange', { title: step.title, change })
                : ws.text('table.refused', { title: step.title }),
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
        // What the user takes as it is need not be made again.
        steps: action.is
          ? withRemakes(ws.steps, action.rows)
          : ws.steps.map((s) => (s.remakes && action.files.includes(s.remakes) ? { ...s, state: 'done' as const } : s)),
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
          {
            id: newId('m'),
            agentId: action.agentId,
            from: action.agentId,
            text: action.text,
            attachments: [],
            ...(action.taskId ? { taskId: action.taskId } : {}),
            ...(action.signIn ? { signIn: action.signIn } : {}),
            at: now(),
          },
        ],
      }
    case 'workAgain': {
      const waiting = new Set(ws.messages.flatMap((m) => m.signIn?.taskIds ?? []))
      return {
        ...ws,
        messages: ws.messages.filter((m) => !m.signIn),
        tasks: ws.tasks.map((k) => (waiting.has(k.id) && k.status === 'failed' ? { ...k, status: 'queued' as const, updatedAt: now() } : k)),
      }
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
            ...(action.taskId ? { taskId: action.taskId } : {}),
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
    case 'writeSubtitles':
      return {
        ...ws,
        scenes: ws.scenes.map((s) =>
          s.id === action.sceneId
            ? { ...s, subtitles: [...(s.subtitles ?? []).filter((k) => !action.lines.some((l) => l.line === k.line)), ...action.lines] }
            : s,
        ),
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
      // Said and done: whoever had the look made has it too, and goes on with it.
      if (action.state === 'said') return workspaceReducer({ ...ws, messages }, { type: 'agentReply', agentId, text: action.report })
      const next = handOver(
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
      return action.forAgent ? { ...next, messages: next.messages.map((m) => (m.id === `done-${action.jobId}` ? { ...m, text: '' } : m)) } : next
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
      comes: s.comes ?? [],
      goes: s.goes ?? [],
      music: s.music ?? same?.music ?? '',
      light: s.light ?? same?.light ?? '',
      set: s.place ? { id: placeId(s.place), name: s.place } : (same?.set ?? null),
      files: same?.files ?? null,
      lightCues: same?.lightCues ?? [],
      ...(same?.subtitles ? { subtitles: same.subtitles } : {}),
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
  const words = (it: Breakdown['characters'][number]): string => (it.description ? `${it.name}: ${it.description}` : it.name)
  const needed = (kind: Asset['kind'], items: Breakdown['characters']): Asset[] =>
    items
      .filter((it) => !ws.assets.some((a) => a.url && a.media === 'image' && subjectOf(a) === it.name))
      .map((it) => ({
        id: newId('asset'),
        kind,
        owner: null,
        name: it.name,
        label: words(it),
        url: null,
        media: 'image',
        source: 'needed',
        step: 'awaiting_confirm',
        trial: false,
      }))
  const described = [...b.characters, ...b.places, ...b.props].filter((it) => it.description)
  const assets = [
    // What is made already is told in the words of the plan as it is now; a title of its own stays.
    ...ws.assets
      .filter((a) => a.source !== 'needed')
      .map((a) => {
        const it = described.find((d) => d.name === a.name)
        return it && (a.label === it.name || a.label.startsWith(`${it.name}: `)) ? { ...a, label: words(it) } : a
      }),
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
  const stands = standsOf(b)
  const project = {
    ...ws.project,
    stands,
    numbers: numbered(
      ws.project.numbers ?? [],
      b.characters.map((c) => c.name),
      listedScenes(b),
      stands,
    ),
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
  if (!ws.steps.some((s) => s.state !== 'done' && s.state !== 'awaiting_user') || going || (ended?.agentId !== lead.id && ended?.assignedBy !== 'background'))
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
