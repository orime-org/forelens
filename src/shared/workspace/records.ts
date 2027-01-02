import { WorkerSchema } from '../agents.js'
import { WorldSchema } from '../world.js'
import { z } from 'zod'
import { mediaOf } from '../made-files.js'
import { GroundMarkSchema } from '../ground-marks.js'
import { AnswerSchema, CardSchema } from '../ask-user.js'
import { SceneFileSchema, PrefabSchema } from '../scene-file.js'
import { MovingSchema, NumberSchema, PlaceThingsSchema } from './things.js'
import { SubtitleLineSchema } from '../subtitles.js'

// The shapes the interface reads for one project (research doc section 8.2). The sample project and, later, the real
// project records use the same shapes; how they are stored on disk is decided when each record is wired up.

const Id = z.string().min(1)
const Frame = z.number().int().nonnegative()

export const AVATAR_COLORS = ['blue', 'green', 'orange', 'pink', 'purple', 'teal', 'yellow'] as const
export const AvatarSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('color'), value: z.enum(AVATAR_COLORS) }),
  z.object({ kind: z.literal('emoji'), value: z.string().min(1), color: z.enum(AVATAR_COLORS) }),
  z.object({ kind: z.literal('image'), url: z.string().min(1) }),
])

// The roles an agent can have; a project can hold any number of each. The director writes the script, knows the whole
// project and hands out the work; filming stages the scenes and makes the clips; audiovisual has everything that is seen
// or heard and is no person, its places, things, light, ambience, effects and music, through the whole film; an actor
// plays one character of the script (boundEntityId holds the character's name).
export const TEMPLATES = ['director', 'filming', 'audiovisual', 'actor', 'general'] as const
export type Template = (typeof TEMPLATES)[number]
// The kinds that can join a crew: a film has the one director its project started with, and the one who keeps its places,
// things and sounds, since two hands would keep them two ways.
export const JoiningSchema = z.enum(TEMPLATES).exclude(['director', 'audiovisual'])
// So many filming agents a film can have; how many it needs, the director settles by its scenes.
export const FILMING_MAX = 20

export const SkillSchema = z.object({ name: z.string().min(1), scope: z.enum(['project', 'everyProject']) })

export const AgentSchema = z.object({
  id: Id,
  name: z.string().min(1),
  avatar: AvatarSchema,
  template: z.enum(TEMPLATES),
  description: z.string(),
  boundEntityId: z.string().min(1).optional(),
  addedBy: z.enum(['default', 'user', 'director']),
  skills: z.array(SkillSchema),
})
export type Agent = z.infer<typeof AgentSchema>
// An agent as the program doing its work, and the director arranging the crew, know it.
export const CrewMemberSchema = AgentSchema.omit({ avatar: true, skills: true })
export type CrewMember = z.infer<typeof CrewMemberSchema>

// path: where the file is on this computer, when it came from one (a drop or the picker).
// `path`: the file on this computer, kept in the project folder; `original`: where it was when the user gave it.
export const AttachmentSchema = z.object({
  id: Id,
  name: z.string().min(1),
  kind: z.enum(['image', 'video', 'audio', 'model', 'skill', 'file']),
  url: z.string(),
  path: z.string().optional(),
  original: z.string().optional(),
})
export type Attachment = z.infer<typeof AttachmentSchema>

// The task table (src/main/project-store.ts) holds source, assigned_by, agent_id, content, status, created_at and
// updated_at; the other fields come from section 8.2 and are added to the table by a migration when tasks are wired up.
export const TASK_STATUSES = ['queued', 'awaiting_user', 'in_progress', 'verifying', 'delegated', 'done', 'failed', 'undone', 'stopped'] as const
export const ReportToSchema = z.object({ agentId: Id, brief: z.string(), title: z.string().optional() })

export const TaskSchema = z.object({
  id: Id,
  // `report`: what an agent did with work another agent handed it, back in the chat of the one who handed it out.
  source: z.enum(['message', 'annotation', 'delegation', 'upload', 'report']),
  assignedBy: z.union([z.literal('user'), Id]),
  agentId: Id,
  content: z.string(),
  status: z.enum(TASK_STATUSES),
  progress: z.object({ step: z.number().int().positive(), steps: z.number().int().positive() }).optional(),
  result: z.string().optional(),
  quote: z.string().optional(),
  undoable: z.boolean(),
  seen: z.boolean(),
  needsConfirm: z.boolean(),
  annotationId: Id.optional(),
  parentTaskId: Id.optional(),
  delegatedTo: Id.optional(),
  // Work another agent handed out: who gets the report when it is done, what they asked for and its short name.
  reportTo: ReportToSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type Task = z.infer<typeof TaskSchema>

// A row of the film's task table, which the director writes and keeps: a piece of work on the way to the finished film,
// and the agent who does it. `awaiting_user`: made and checked, and the user has yet to agree to it;
// `files`: what they look at for that, by path in the project folder. `checking`: made, and somebody who did not make it
// is looking whether it is; only then it is `done`, and `checked` says that it went that way. `remakes`: the file it
// makes again, whose sources were exchanged; ForeLens puts such a row in by itself.
// What the user looks at in ForeLens itself to agree to a row: the papers of the film, and the film as it plays.
export const SHOWN = ['original', 'script', 'plan', 'shots', 'film'] as const
export type Shown = (typeof SHOWN)[number]
export const STEP_STATES = ['todo', 'in_progress', 'checking', 'awaiting_user', 'done'] as const
export const StepSchema = z
  .object({
    title: z.string().min(1),
    who: z.string().optional(),
    state: z.enum(STEP_STATES),
    files: z.array(z.string().min(1)).optional(),
    shows: z.array(z.enum(SHOWN)).optional(),
    remakes: z.string().optional(),
    checked: z.literal(true).optional(),
  })
  // Projects from before made pictures and clips stopped waiting for a yes: the user pins notes on those instead.
  .transform((s) => (s.state === 'awaiting_user' && s.files?.some(mediaOf) ? { ...s, state: 'in_progress' as const } : s))
export type Step = z.infer<typeof StepSchema>
// Rows for what has to be made again, put before the first row that is not done; what is on the table already stays once.
export function withRemakes(steps: Step[], rows: Step[]): Step[] {
  const anew = rows.filter((r, i) => !steps.some((s) => s.remakes === r.remakes && s.state !== 'done') && rows.findIndex((x) => x.remakes === r.remakes) === i)
  const at = steps.findIndex((s) => s.state !== 'done')
  return anew.length === 0 ? steps : steps.toSpliced(at < 0 ? steps.length : at, 0, ...anew)
}

// Something to generate at the gateway; `scene`: the scene the one clip is the whole real video of; `shows`: who or what
// a picture is of; `scenes`: the scenes it is made for.
export const GenerationRequestSchema = z.object({
  title: z.string().min(1),
  model: z.string().min(1),
  input: z.record(z.string(), z.unknown()),
  scene: Id.optional(),
  shows: z.string().min(1).optional(),
  state: z.string().min(1).optional(),
  anew: z.string().min(1).optional(),
  scenes: z.array(Id).optional(),
})
export type GenerationRequest = z.infer<typeof GenerationRequestSchema>

export const ChatMessageSchema = z.object({
  id: Id,
  agentId: Id,
  from: z.union([z.literal('user'), Id]),
  text: z.string(),
  attachments: z.array(AttachmentSchema),
  note: z.string().optional(),
  taskId: Id.optional(),
  action: z.enum(['look', 'confirm']).optional(),
  // A card of questions the agent put to the user with its ask_user tool, and the answers once given.
  ask: z.object({ callId: z.string().min(1), card: CardSchema, answers: AnswerSchema.optional() }).optional(),
  // The agent could not work, since its program is not installed or not signed in: which one, and the tasks that wait for it.
  signIn: z.object({ program: z.string().min(1), taskIds: z.array(Id) }).optional(),
  // What the agent thought before it replied, and for how long once it stopped.
  thinking: z.object({ text: z.string(), ms: z.number().optional() }).optional(),
  // The tool the agent is using while its reply is being written.
  tool: z.string().optional(),
  // On a background job's message while it runs: what the job is, last said and is doing now, and the
  // handed-out work it belongs to. Not kept in the log.
  job: z
    .object({
      title: z.string(),
      said: z.string(),
      doing: z.string(),
      scene: z.string().optional(),
      scenes: z.array(z.string()).optional(),
      reportTo: ReportToSchema.optional(),
    })
    .optional(),
  // Said while the agent worked, which has not read it yet. Not kept in the log.
  unread: z.literal(true).optional(),
  at: z.string(),
})
export type ChatMessage = z.infer<typeof ChatMessageSchema>

const Point3 = z.tuple([z.number(), z.number(), z.number()])
// Where the free view's camera stands and what it looks at.
export const FreePoseSchema = z.object({ position: Point3, target: Point3 })
export type FreePose = z.infer<typeof FreePoseSchema>

// The whole place on the preview a note was made on: the view, the scene camera drawing the picture there, the edit
// version that chose that camera in the cut, and the free camera's pose.
export const PictureViewSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('cut'), cameraId: z.string(), cutId: z.string() }),
  z.object({ kind: z.literal('camera'), cameraId: z.string() }),
  z.object({ kind: z.literal('free'), pose: FreePoseSchema }),
])
export type PictureView = z.infer<typeof PictureViewSchema>

export const AnnotationOnSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('picture'),
    look: z.enum(['preview', 'final']),
    sceneId: Id,
    frame: Frame,
    x: z.number(),
    y: z.number(),
    entityId: z.string().nullable(),
    generationId: Id.optional(),
    view: PictureViewSchema.optional(),
  }),
  z.object({ kind: z.literal('image'), assetId: Id, x: z.number(), y: z.number() }),
  // On a file of the project folder: a point of a picture, a moment of a video or sound, words of a text, or all of it.
  // `page` is the page of an agent the picture or video was seen in.
  z.object({
    kind: z.literal('file'),
    path: z.string().min(1),
    page: z.string().min(1).optional(),
    x: z.number().optional(),
    y: z.number().optional(),
    seconds: z.number().nonnegative().optional(),
    quote: z.string().min(1).optional(),
  }),
  // On a film document: the script, unless `paper` names another.
  z.object({ kind: z.literal('script'), paper: z.enum(['original', 'plan', 'shots']).optional(), quote: z.string().min(1), sceneId: Id.optional() }),
  // On a block of the timeline; `frame` is the moment in it that was clicked.
  z.object({
    kind: z.literal('timeline'),
    sceneId: Id,
    row: z.string().min(1),
    startFrame: Frame,
    endFrame: Frame,
    frame: Frame.optional(),
    label: z.string().optional(),
  }),
  // On everything made for a scene.
  z.object({ kind: z.literal('scene'), sceneId: Id }),
  // On a page, x is across its width (0-1) and y is in page pixels from its top, so a pin stays on its content.
  z.object({
    kind: z.literal('page'),
    pageId: Id,
    x: z.number(),
    y: z.number(),
    elementText: z.string(),
    // The element the note is on, as the child indices from the page's body down, and the place in it as shares of its
    // width and height: the pin goes where the element goes.
    anchor: z.object({ path: z.array(z.number().int().nonnegative()), x: z.number(), y: z.number() }).optional(),
  }),
])
export type AnnotationOn = z.infer<typeof AnnotationOnSchema>

export const AnnotationSchema = z.object({ id: Id, on: AnnotationOnSchema, text: z.string(), taskId: Id })
export type Annotation = z.infer<typeof AnnotationSchema>

// taskId: the task whose result the page is, so Take a look on that task opens it.
export const PageSchema = z.object({ id: Id, title: z.string().min(1), agentId: Id, taskId: Id.optional(), html: z.string() })
export type Page = z.infer<typeof PageSchema>

// The assets table holds path, hash, size, duration and source; kind, owner, generation step and trial are added by a
// migration when the asset library is wired up.
export const ASSET_STEPS = ['awaiting_confirm', 'generating', 'verifying', 'ready'] as const
export const AssetSchema = z.object({
  id: Id,
  kind: z.enum(['reference', 'location', 'lighting', 'sound', 'video', 'model', 'upload']),
  // The entity, set or agent the asset belongs to; null for a file the user dropped in that nobody has taken yet.
  owner: z.string().min(1).nullable(),
  label: z.string(),
  // Who or what it shows, as the script names them. A picture of a character, thing or place is `ready` once
  // it is in use, and goes into every video they are seen in.
  name: z.string().min(1).optional(),
  // The scenes it was made for, as the agent said when it had it made.
  scenes: z.array(Id).optional(),
  // The one picture everything else of whom it shows is drawn from.
  base: z.literal(true).optional(),
  // How they look in it, when that is not as on the base picture: a state of the plan.
  state: z.string().min(1).optional(),
  url: z.string().nullable(),
  media: z.enum(['image', 'video', 'audio', 'model']),
  source: z.enum(['user', 'generated', 'needed']),
  step: z.enum(ASSET_STEPS),
  trial: z.boolean(),
  usage: z.enum(['direct', 'reference']).optional(),
  forAgentId: Id.optional(),
  // As in a chat file: where a file the user dropped in is kept, and where it was.
  path: z.string().optional(),
  original: z.string().optional(),
  // The prompt a generated or still-needed asset is made from.
  prompt: z.string().optional(),
})
export type Asset = z.infer<typeof AssetSchema>

export const GENERATION_STATUSES = ['generating', 'verifying', 'ready', 'stale'] as const
export const STALE_REASONS = ['previewChanged', 'previousSceneChanged', 'styleChanged', 'lookChanged'] as const
export const GenerationSchema = z.object({
  id: Id,
  target: z.discriminatedUnion('kind', [z.object({ kind: z.literal('scene'), sceneId: Id }), z.object({ kind: z.literal('music') })]),
  version: z.number().int().positive(),
  status: z.enum(GENERATION_STATUSES),
  staleReason: z.enum(STALE_REASONS).optional(),
  mode: z.enum(['trial', 'delivery']),
  costUsd: z.number().nonnegative(),
  videoUrl: z.string().nullable(),
})
export type Generation = z.infer<typeof GenerationSchema>

export const LightCueSchema = z.object({ id: Id, sceneId: Id, startFrame: Frame, endFrame: Frame, description: z.string() })
export type LightCue = z.infer<typeof LightCueSchema>

export const OutputPartSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), text: z.string() }),
  z.object({ kind: z.literal('tags'), tags: z.array(z.object({ text: z.string(), tone: z.enum(['ok', 'warn', 'plain']) })) }),
  z.object({ kind: z.literal('list'), items: z.array(z.string()) }),
  z.object({ kind: z.literal('code'), file: z.string(), code: z.string() }),
  z.object({ kind: z.literal('references'), assetIds: z.array(Id) }),
  z.object({ kind: z.literal('button'), action: z.enum(['openScript', 'openAssets', 'openPage']), label: z.string(), pageId: Id.optional() }),
  z.object({ kind: z.literal('derived'), from: z.enum(['actionTrack', 'stateTrack', 'cut', 'cameraShots', 'lightCues', 'sounds']) }),
])
// key: what the section is, for code that reads it (the AIGC agent's prompts); the title is only shown.
export const OutputSectionSchema = z.object({ key: z.string().min(1).optional(), title: z.string().min(1), parts: z.array(OutputPartSchema) })
export type OutputSection = z.infer<typeof OutputSectionSchema>

// The script is a BlockNote document split by scene (section 8.2 Script); here only the blocks the screenplay uses.
export const ScriptBlockSchema = z.object({ type: z.enum(['sceneHeading', 'sceneLine', 'action', 'character', 'dialogue']), text: z.string() })
// How a screenplay is laid out: the way of mainland China (a numbered heading, the name and the line together) or of Hollywood.
export const ScriptFormatSchema = z.enum(['mainland', 'hollywood'])
export const ScriptSchema = z.object({
  format: ScriptFormatSchema.optional(),
  sections: z.array(z.object({ sceneId: z.string().nullable(), blocks: z.array(ScriptBlockSchema) })),
})
export type Script = z.infer<typeof ScriptSchema>

// The format the project settled on; until then a script in Chinese is laid out the mainland way, any other the Hollywood way.
export function scriptFormat(script: Script): z.infer<typeof ScriptFormatSchema> {
  if (script.format) return script.format
  const text = script.sections.flatMap((s) => s.blocks.map((b) => b.text)).join('')
  return /\p{Script=Han}/u.test(text) && !/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(text) ? 'mainland' : 'hollywood'
}

export const NotificationTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('agent'), agentId: Id }),
  z.object({ kind: z.literal('task'), taskId: Id }),
  z.object({ kind: z.literal('page'), pageId: Id }),
  z.object({ kind: z.literal('asset'), assetId: Id }),
  z.object({ kind: z.literal('script') }),
  z.object({ kind: z.literal('assets') }),
  z.object({ kind: z.literal('generation'), generationId: Id }),
  z.object({ kind: z.literal('scene'), sceneId: Id }),
  z.object({ kind: z.literal('moment'), sceneId: Id, frame: Frame, entityId: z.string().optional() }),
])
export const NotificationSchema = z.object({ id: Id, text: z.string(), target: NotificationTargetSchema })
export type Notification = z.infer<typeof NotificationSchema>

// What a project used: the tokens of one agent call (null when its program does not report them; `cached` is the part of
// `input` read from the cache), or what one generation at the gateway cost (null when the gateway named no cost).
const TokensSchema = z.object({ input: z.number().nonnegative(), cached: z.number().nonnegative(), output: z.number().nonnegative() })
export type Tokens = z.infer<typeof TokensSchema>
export const SpendingSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('agent'),
    id: Id,
    at: z.string(),
    agentId: Id,
    program: z.string(),
    model: z.string().optional(),
    tokens: TokensSchema.nullable(),
  }),
  z.object({
    kind: z.literal('generation'),
    id: Id,
    at: z.string(),
    agentId: Id,
    title: z.string(),
    model: z.string().optional(),
    costUsd: z.number().nonnegative().nullable(),
    failed: z.boolean(),
  }),
])
export type Spending = z.infer<typeof SpendingSchema>

// A scene as it is stored (scenes/<id>/scene.json and world/prefabs), turned into a SceneBundle to be shown.
export const SceneFilesSchema = z.object({
  scene: SceneFileSchema,
  prefabs: z.record(z.string(), PrefabSchema),
  // Marks in the ground from the scenes before.
  // ponytail: as they were when this scene was last read; read it again when an earlier scene changes, if that is missed.
  before: z.array(GroundMarkSchema).optional(),
})

// What one character does and feels in one planned shot, counted from 1.
export const ActingSchema = z.object({
  shot: z.number().int().positive(),
  name: z.string().min(1),
  does: z.string().default(''),
  feels: z.string().default(''),
})
export type Acting = z.infer<typeof ActingSchema>

// Someone or something that looks otherwise in a scene than on their base picture: another age, other clothes, hurt, wet,
// a room after the fire. `of`: the state it is a change of, when that is not the base; `shots`: the planned shots it is
// so in, counted from 1, left out for the whole scene; `pictured` false: only where it is, how it is turned or opened, or
// what a lamp throws on it is another, or a shot itself brings it about (a track, a spill), which the white model and the
// words carry, so it needs no picture of its own. Another hour of the day or other weather does.
export const StateSchema = z.object({
  name: z.string().min(1),
  state: z.string().min(1),
  changes: z.string().min(1),
  stays: z.string().min(1),
  of: z.string().min(1).optional(),
  shots: z.array(z.number().int().positive()).min(1).optional(),
  pictured: z.boolean().optional(),
})
export type State = z.infer<typeof StateSchema>

export const WorkspaceSceneSchema = z.object({
  id: Id,
  title: z.string().min(1),
  summary: z.string(),
  acting: z.array(ActingSchema).optional(),
  // The planned shots, counted from 1, of which it is said that nobody is seen in them.
  nobodyIn: z.array(z.number().int().positive()).optional(),
  // Who and what looks otherwise here; everyone and everything else is as on their base picture.
  states: z.array(StateSchema).optional(),
  // The things that come into it and that go, beyond what stands in its place.
  comes: z.array(MovingSchema).optional(),
  goes: z.array(MovingSchema).optional(),
  music: z.string(),
  // The scene's light as the director's plan puts it: where it comes from, how bright and warm it is, how it changes.
  light: z.string().default(''),
  // The location (Set) the scene plays in; one location agent is bound to it across scenes.
  // The set the scene plays in, named as the user calls it.
  set: z.object({ id: z.string().min(1), name: z.string().min(1) }).nullable(),
  // null until the scene has been staged; the sample's scenes always have one.
  files: SceneFilesSchema.nullable(),
  lightCues: z.array(LightCueSchema),
  // What was written or moved in its subtitles; the rest follows from its lines and their voices.
  subtitles: z.array(SubtitleLineSchema).optional(),
})

export const QueuedMessageSchema = z.object({ id: Id, agentId: Id, text: z.string(), attachments: z.array(AttachmentSchema) })

export const WorkspaceSchema = z.object({
  project: z.object({
    id: Id,
    title: z.string().min(1),
    source: z.enum(['sample', 'memory', 'folder']),
    root: z.string().nullable(),
    // Who does this project's work, picked by the user when the project was started.
    worker: WorkerSchema.optional().catch(undefined),
    // What the user agreed on with the director before anything is built: how the film looks, and its music.
    style: z.string(),
    music: z.string().default(''),
    // The novel, story or other source the film is made from, as its path in the project folder; none for an own idea.
    original: z.string().optional(),
    // What stands in each place, and the number of every piece in the film.
    stands: z.array(PlaceThingsSchema).optional(),
    numbers: z.array(NumberSchema).optional(),
    format: z.object({ fps: z.number().int().positive(), width: z.number().int().positive(), height: z.number().int().positive(), world: WorldSchema }),
  }),
  scenes: z.array(WorkspaceSceneSchema),
  agents: z.array(AgentSchema),
  // Characters whose actor was removed; a later breakdown does not bring the actor back.
  withoutActor: z.array(z.string()).optional(),
  tasks: z.array(TaskSchema),
  steps: z.array(StepSchema),
  messages: z.array(ChatMessageSchema),
  queue: z.array(QueuedMessageSchema),
  annotations: z.array(AnnotationSchema),
  pages: z.array(PageSchema),
  assets: z.array(AssetSchema),
  generations: z.array(GenerationSchema),
  outputs: z.record(z.string(), z.array(OutputSectionSchema)),
  script: ScriptSchema,
  notifications: z.array(NotificationSchema),
})
export type WorkspaceRecords = z.infer<typeof WorkspaceSchema>

// Where the plan of the whole film stands in .forelens/records.json: written and read back by the window, and read by
// whoever judges the work against it.
export const KeptLookSchema = z.object({
  look: z
    .object({
      style: z.string().default(''),
      music: z.string().default(''),
      original: z.string().optional(),
      stands: z.array(PlaceThingsSchema).optional(),
      numbers: z.array(NumberSchema).optional(),
    })
    .optional(),
})
