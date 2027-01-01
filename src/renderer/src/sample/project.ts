import { REAL_WORLD } from '../../../shared/world.js'
import { fromSample } from '../../../shared/scene-file.js'
import { FILM_NAMES, readingSample } from '../../../shared/samples/reading.js'
import { receivingSample, visitorSample, VISITOR_SECOND_CUT } from '../../../shared/samples/film.js'
import {
  AVATAR_COLORS,
  type Agent,
  type Asset,
  type ChatMessage,
  type Generation,
  type Notification,
  type OutputSection,
  type Page,
  type Task,
  type WorkspaceRecords,
} from '../../../shared/workspace/records.js'
import { fileName } from '../app/folder.js'
import { isOpen, makeWorkspace, type Text, type Workspace } from '../app/workspace.js'
import { workspaceReducer } from '../app/workspace-reducer.js'
import { samplePageHtml } from './pages.js'
import { sampleMediaUrl } from './media.js'

// The sample film "The Letter": every screen of the interface and every state it can show, filled with sample data
// (design section 6.2). Words come from locales/sample/<code>.json through `text`, so the sample follows the
// interface language. Replaced piece by piece as real records are wired up.

export const SAMPLE_PROJECT_ID = 'sample-letter'

const SET_ID = 'living-room'
const AT = '2026-12-13T09:00:00.000Z'

type AgentSeed = [id: string, template: Agent['template'], color: (typeof AVATAR_COLORS)[number], addedBy: Agent['addedBy'], bound?: string]

const AGENTS: AgentSeed[] = [
  ['director', 'director', 'blue', 'default'],
  ['filming', 'filming', 'orange', 'default'],
  ['audiovisual', 'audiovisual', 'green', 'default'],
  ['lin', 'actor', 'pink', 'director', 'lin'],
  ['mei', 'actor', 'pink', 'director', 'mei'],
  ['tao', 'actor', 'pink', 'director', 'tao'],
]

function agents(text: Text, names: Record<string, string>): Agent[] {
  return AGENTS.map(([id, template, color, addedBy, bound]) => ({
    id,
    name: bound ? names[bound]! : text(`template.${template}`),
    avatar: { kind: 'color', value: color },
    template,
    description: text(`templateDescription.${template}`),
    ...(bound ? { boundEntityId: bound } : {}),
    addedBy,
    skills: id === 'filming' ? [{ name: text('sample.skill.seedancePrompts'), scope: 'everyProject' }] : [],
  }))
}

// One task in each status the task list can show (section 8.2 Task).
function tasks(text: Text): Task[] {
  const task = (id: string, agentId: string, fields: Partial<Task> & Pick<Task, 'status' | 'source'>): Task => ({
    id,
    agentId,
    assignedBy: 'user',
    content: text(`sample.task.${id}`),
    undoable: false,
    seen: true,
    needsConfirm: false,
    createdAt: AT,
    updatedAt: AT,
    ...fields,
  })
  return [
    task('k3', 'filming', { status: 'in_progress', source: 'annotation', annotationId: 'p3', progress: { step: 1, steps: 3 } }),
    task('k4', 'filming', {
      status: 'in_progress',
      source: 'delegation',
      assignedBy: 'director',
      progress: { step: 2, steps: 4 },
      result: text('sample.task.k4.rejected'),
    }),
    task('k2', 'filming', { status: 'queued', source: 'annotation', annotationId: 'p2' }),
    task('k9', 'filming', { status: 'awaiting_user', source: 'message', result: text('sample.task.k9.suggestion') }),
    task('k7', 'filming', { status: 'verifying', source: 'delegation', assignedBy: 'director', result: text('sample.task.k7.result') }),
    task('k10', 'director', { status: 'delegated', source: 'message', delegatedTo: 'lin' }),
    task('k11', 'lin', { status: 'queued', source: 'delegation', assignedBy: 'director', parentTaskId: 'k10' }),
    task('k8', 'filming', { status: 'done', source: 'message', result: text('sample.task.k8.result'), seen: false, undoable: true }),
    task('k6', 'filming', { status: 'done', source: 'delegation', assignedBy: 'filming', result: text('sample.task.k6.result'), undoable: true }),
    task('k1', 'lin', { status: 'done', source: 'annotation', annotationId: 'p1', result: text('sample.task.k1.result'), undoable: true }),
    task('k12', 'director', {
      status: 'done',
      source: 'annotation',
      annotationId: 'p4',
      quote: text('sample.script.reading.line'),
      result: text('sample.task.k12.result'),
    }),
    task('k13', 'filming', { status: 'in_progress', source: 'delegation', assignedBy: 'director', result: text('sample.task.k13.result') }),
    task('k14', 'filming', { status: 'failed', source: 'delegation', assignedBy: 'director', result: text('sample.task.k14.result') }),
    task('k15', 'filming', { status: 'undone', source: 'message', result: text('sample.task.k15.result') }),
    task('k16', 'filming', { status: 'queued', source: 'annotation', annotationId: 'p5' }),
    task('k17', 'filming', { status: 'done', source: 'annotation', annotationId: 'p6', result: text('sample.task.k17.result') }),
    task('k18', 'filming', { status: 'stopped', source: 'delegation', assignedBy: 'director' }),
  ]
}

function messages(text: Text): ChatMessage[] {
  const m = (id: string, agentId: string, from: ChatMessage['from'], extra: Partial<ChatMessage> = {}): ChatMessage => ({
    id,
    agentId,
    from,
    text: text(`sample.chat.${id}`),
    attachments: [],
    at: AT,
    ...extra,
  })
  return [
    m('d1', 'director', 'user', { taskId: 'k10' }),
    m('d2', 'director', 'director'),
    m('d3', 'director', 'director', { action: 'look', taskId: 'k8' }),
    m('d4', 'director', 'director', { taskId: 'k13' }),
    m('a1', 'filming', 'user', { taskId: 'k8' }),
    m('a2', 'filming', 'filming', { taskId: 'k8', action: 'look' }),
    m('g1', 'filming', 'director', { note: text('chat.assignedBy', { name: text('template.director') }), taskId: 'k4' }),
    m('g2', 'filming', 'director', { note: text('chat.returnedByDirector'), taskId: 'k4' }),
    m('l1', 'lin', 'user', { taskId: 'k1' }),
    m('l2', 'lin', 'lin', { taskId: 'k1' }),
  ]
}

function assets(text: Text): Asset[] {
  const a = (id: string, kind: Asset['kind'], owner: string | null, fields: Partial<Asset> = {}): Asset => ({
    id,
    kind,
    owner,
    label: text(`sample.asset.${id}`),
    url: sampleMediaUrl(`${id}.png`),
    media: 'image',
    source: 'generated',
    step: 'ready',
    trial: false,
    ...fields,
  })
  return [
    a('ref-lin', 'reference', 'lin', { source: 'user', usage: 'reference', forAgentId: 'lin' }),
    a('ref-mei', 'reference', 'mei', { url: null, source: 'needed', step: 'awaiting_confirm', prompt: text('sample.output.aigc.imageMei') }),
    a('ref-tao', 'reference', 'tao', { prompt: text('sample.output.aigc.imageTao') }),
    a('ref-letter', 'reference', 'letter'),
    a('room-1', 'location', SET_ID),
    a('room-2', 'location', SET_ID, { trial: true }),
    a('room-3', 'location', SET_ID, { url: null, source: 'needed', step: 'verifying' }),
    a('light-lamp', 'lighting', SET_ID, { source: 'user', usage: 'reference' }),
    a('light-window', 'lighting', SET_ID, { url: null, source: 'needed', step: 'generating' }),
    a('sfx-steps', 'sound', 'sound', { url: sampleMediaUrl('steps.wav'), media: 'audio', source: 'user', usage: 'direct' }),
    a('upload-coat', 'upload', 'lin', { source: 'user', usage: 'reference', forAgentId: 'filming' }),
  ]
}

function generations(): Generation[] {
  const g = (id: string, sceneId: string, version: number, status: Generation['status'], fields: Partial<Generation> = {}): Generation => ({
    id,
    target: { kind: 'scene', sceneId },
    version,
    status,
    mode: 'delivery',
    costUsd: 1.5,
    videoUrl: status === 'generating' ? null : sampleMediaUrl(`${sceneId}-v${version}.mp4`),
    ...fields,
  })
  return [
    g('gen-r1', 'receiving', 1, 'ready'),
    g('gen-r2', 'receiving', 2, 'stale', { staleReason: 'previewChanged' }),
    g('gen-d1', 'reading', 1, 'ready', { mode: 'trial', costUsd: 0.3 }),
    g('gen-d2', 'reading', 2, 'stale', { staleReason: 'lookChanged' }),
    g('gen-d3', 'reading', 3, 'generating', { costUsd: 0 }),
    { id: 'gen-m1', target: { kind: 'music' }, version: 1, status: 'verifying', mode: 'delivery', costUsd: 0.1, videoUrl: null },
  ]
}

function pages(text: Text): Page[] {
  return (['looks', 'bio', 'board'] as const).map((id) => ({
    id,
    title: text(`sample.page.${id}.title`),
    agentId: 'filming',
    ...(id === 'looks' ? { taskId: 'k8' } : {}),
    html: samplePageHtml(id, text),
  }))
}

function outputs(text: Text): Record<string, OutputSection[]> {
  const s = (key: string, ...parts: OutputSection['parts']): OutputSection => ({ key, title: text(`output.${key}`), parts })
  const say = (key: string): OutputSection['parts'][number] => ({ kind: 'text', text: text(`sample.output.${key}`) })
  return {
    director: [s('sceneNote', say('director.note')), s('crew', { kind: 'derived', from: 'cut' })],
    filming: [
      s('missingReferences', { kind: 'references', assetIds: ['ref-mei'] }),
      s('style', say('art.style')),
      s('looks', say('art.looks'), { kind: 'button', action: 'openPage', label: text('sample.page.looks.title'), pageId: 'looks' }),
      s('videoPrompt', say('aigc.videoPrompt'), {
        kind: 'tags',
        tags: [
          { text: text('output.check.references', { count: 3, max: 9 }), tone: 'ok' },
          { text: text('output.check.mentions'), tone: 'ok' },
          { text: text('output.check.length'), tone: 'ok' },
        ],
      }),
      s('imagePrompts', { kind: 'list', items: [text('sample.output.aigc.imageMei')] }),
      s('soundPrompt', say('aigc.soundPrompt')),
      s('musicPrompt', say('aigc.musicPrompt')),
      s('library', { kind: 'button', action: 'openAssets', label: text('output.openAssets') }),
      s('lightCues', { kind: 'derived', from: 'lightCues' }),
      s('lightingReferences', { kind: 'references', assetIds: ['light-lamp', 'light-window'] }),
      s('forAigc', say('lighting.forAigc')),
      s('layout', say('room.layout')),
      s('locationReferences', { kind: 'references', assetIds: ['room-1', 'room-2', 'room-3'] }),
      s('forAigc', say('room.forAigc')),
      s('cut', { kind: 'derived', from: 'cut' }),
      s('code', {
        kind: 'code',
        file: 'actions/cam-a-pull-back.ts',
        code: "export const pullBack = { camera: 'cam-a', from: 192, to: 288, distance: [2.5, 4] }",
      }),
      s('checks', {
        kind: 'tags',
        tags: [
          { text: text('output.check.inFrame'), tone: 'ok' },
          { text: text('output.check.locks'), tone: 'ok' },
        ],
      }),
      s('exports', say('tech.exports')),
      s('sounds', { kind: 'derived', from: 'sounds' }),
      s('forAigc', say('sound.forAigc')),
      s('music', say('music.score')),
      s('forAigc', say('music.forAigc')),
    ],
    lin: [
      s('actionTrack', { kind: 'derived', from: 'actionTrack' }),
      s('references', { kind: 'references', assetIds: ['ref-lin'] }),
      s('forAigc', say('lin.forAigc')),
    ],
  }
}

function script(text: Text): WorkspaceRecords['script'] {
  const scene = (id: string, blocks: WorkspaceRecords['script']['sections'][number]['blocks']): WorkspaceRecords['script']['sections'][number] => ({
    sceneId: id,
    blocks: [{ type: 'sceneHeading', text: text(`sample.scene.${id}.title`) }, { type: 'sceneLine', text: text('sample.script.sceneLine') }, ...blocks],
  })
  return {
    sections: [
      scene('receiving', [{ type: 'action', text: text('sample.script.receiving.action') }]),
      scene('reading', [
        { type: 'action', text: text('sample.script.reading.action') },
        { type: 'character', text: text('sample.entity.lin') },
        { type: 'dialogue', text: text('sample.script.reading.line') },
      ]),
      scene('visitor', [{ type: 'action', text: text('sample.script.visitor.action') }]),
    ],
  }
}

// What the user said in the sample, in the chat or as a note, that an agent has not taken up.
const said = (ws: Workspace): Set<string> =>
  new Set(ws.messages.flatMap((m) => (m.from === 'user' && m.at !== AT && m.taskId && ws.tasks.some((k) => k.id === m.taskId && isOpen(k)) ? [m.taskId] : [])))
export const wantsAnswer = (ws: Workspace): boolean => ws.project.source === 'sample' && (ws.queue.length > 0 || said(ws).size > 0)

// The sample as the user's own project in the folder `root`: its scenes, script and crew, with what the user said and
// brought in, and the pages they noted something on. The made-up tasks, talk, pictures and videos stay in the sample, so
// the crew works from what is there.
export function ownProject(ws: Workspace, root: string): Workspace {
  const mine = said(ws)
  const made = new Set(assets(ws.text).map((a) => a.id))
  const annotations = ws.annotations.filter((a) => mine.has(a.taskId))
  const pages = ws.pages.filter((p) => annotations.some((a) => a.on.kind === 'page' && a.on.pageId === p.id))
  const own: Workspace = {
    ...ws,
    project: { ...ws.project, id: root, root, source: 'folder', title: fileName(root) },
    agents: ws.agents.map((a) => ({ ...a, skills: [] })),
    tasks: ws.tasks.filter((k) => mine.has(k.id)),
    messages: ws.messages.filter((m) => m.taskId && mine.has(m.taskId)),
    annotations,
    assets: ws.assets.filter((a) => !made.has(a.id)),
    queue: [],
    pages,
    generations: [],
    outputs: {},
    notifications: [],
    ui: { ...ws.ui, look: 'preview', pageId: pages.some((p) => p.id === ws.ui.pageId) ? ws.ui.pageId : null, finalBySceneId: {} },
  }
  const sent = ws.queue.reduce((w, q) => workspaceReducer(w, { type: 'send', agentId: q.agentId, text: q.text, attachments: q.attachments }), own)
  return { ...sent, messages: sent.messages.map((m, i) => (i === 0 ? { ...m, note: ws.text('sample.saved', { path: root }) } : m)) }
}

// Delivered a little while after the sample opens, so the notification bar and the system notification have a source.
export function sampleLaterNotification(text: Text): Notification {
  return { id: 'n-later', text: text('sample.notification.later'), target: { kind: 'page', pageId: 'looks' } }
}
export const SAMPLE_NOTIFICATION_DELAY_MS = 20_000

export function sampleWorkspace(text: Text): Workspace {
  const scenes = [receivingSample(), readingSample(), visitorSample()].map((sample) => {
    const { file, prefabs } = fromSample(sample)
    const id = sample.scene.id
    const editVersions = id === 'visitor' ? [...file.editVersions, VISITOR_SECOND_CUT] : file.editVersions
    const entities = Object.fromEntries(Object.entries(file.entities).map(([eid, e]) => [eid, { ...e, name: text(`sample.entity.${eid}`) }]))
    return {
      id,
      title: text(`sample.scene.${id}.title`),
      summary: text(`sample.scene.${id}.summary`),
      music: text(`sample.scene.${id}.music`),
      light: '',
      set: { id: SET_ID, name: text('sample.set.livingRoom') },
      files: { scene: { ...file, entities, editVersions }, prefabs },
      lightCues: [
        { id: `${id}-l1`, sceneId: id, startFrame: 0, endFrame: Math.floor(sample.scene.lengthFrames / 2), description: text('sample.light.lamp') },
        {
          id: `${id}-l2`,
          sceneId: id,
          startFrame: Math.floor(sample.scene.lengthFrames / 2),
          endFrame: sample.scene.lengthFrames,
          description: text('sample.light.doorway'),
        },
      ],
    }
  })
  const names = { ...Object.fromEntries(Object.keys(FILM_NAMES).map((id) => [id, text(`sample.entity.${id}`)])), [SET_ID]: text('sample.agent.room') }
  const records: WorkspaceRecords = {
    project: {
      id: SAMPLE_PROJECT_ID,
      title: text('sample.title'),
      source: 'sample',
      root: null,
      style: text('sample.style'),
      music: '',
      format: { fps: 24, width: 1920, height: 1080, world: REAL_WORLD },
    },
    scenes,
    agents: agents(text, names),
    tasks: tasks(text),
    messages: messages(text),
    queue: [],
    annotations: [
      {
        id: 'p1',
        on: {
          kind: 'picture',
          look: 'preview',
          sceneId: 'reading',
          frame: 24,
          x: 0.52,
          y: 0.58,
          entityId: 'lin',
          view: { kind: 'cut', cameraId: 'cam-a', cutId: 'cut-1' },
        },
        text: text('sample.task.k1'),
        taskId: 'k1',
      },
      {
        id: 'p2',
        on: {
          kind: 'picture',
          look: 'preview',
          sceneId: 'receiving',
          frame: 127,
          x: 0.6,
          y: 0.5,
          entityId: 'letter',
          view: { kind: 'camera', cameraId: 'cam-e' },
        },
        text: text('sample.task.k2'),
        taskId: 'k2',
      },
      { id: 'p3', on: { kind: 'timeline', sceneId: 'receiving', row: 'cut', startFrame: 0, endFrame: 96 }, text: text('sample.task.k3'), taskId: 'k3' },
      { id: 'p4', on: { kind: 'script', quote: text('sample.script.reading.line'), sceneId: 'reading' }, text: text('sample.task.k12'), taskId: 'k12' },
      { id: 'p5', on: { kind: 'image', assetId: 'room-1', x: 0.3, y: 0.4 }, text: text('sample.task.k16'), taskId: 'k16' },
      {
        id: 'p6',
        on: { kind: 'page', pageId: 'looks', x: 0.6, y: 120, elementText: text('sample.page.looks.title') },
        text: text('sample.task.k17'),
        taskId: 'k17',
      },
    ],
    pages: pages(text),
    steps: [],
    assets: assets(text),
    generations: generations(),
    outputs: outputs(text),
    script: script(text),
    notifications: [{ id: 'n1', text: text('sample.notification.looks'), target: { kind: 'task', taskId: 'k8' } }],
  }
  return makeWorkspace(records, text)
}
