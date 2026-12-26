import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { z } from 'zod'
import { resolveSegments } from '../shared/edit-version.js'
import { colorName, entityColors } from '../shared/entity-colors.js'
import { CameraSchema } from '../shared/camera.js'
import { LOOKS } from '../shared/look.js'
import { SHOT_LIBRARY } from '../shared/shot-library.js'
import { shotFrames, shotOf, type ShotFrame } from '../shared/shot-page.js'
import { mediaOf, titleOf, viewedAs } from '../shared/made-files.js'
import { FILM_MODELS, FINAL_OF, isFinal, modelProblem, SAMPLE_DAYS, STORY_VIDEO, WORDS_VIDEO } from '../shared/film-models.js'
import type { WindowRequest } from '../shared/window-request.js'
import { GenerationSchema, type GenerationRequest } from '../shared/workspace/records.js'
import { PlaceFileSchema, PrefabSchema, SceneFileSchema, type SceneBundle } from '../shared/scene-file.js'
import {
  fileOf,
  generatedFrames,
  isCharacter,
  isPlace,
  loneFrames,
  pictureProblem,
  baseOf,
  filesInState,
  picturesInUse,
  picturesOf,
  readLibrary,
  stateOf,
  thingsIn,
  voicesInUse,
  seenIn,
  speakersIn,
  subjectOf,
  voiceProblem,
  type Library,
  type Made,
} from '../shared/workspace/pictures.js'
import { assetOf, drawnFromProblem, listed as listedFiles, madeForScene, madeOutOf, replacedIn, roleOf, traced } from '../shared/workspace/roots.js'
import { feelingProblem } from '../shared/workspace/acting.js'
import {
  clipsBeside,
  madeOfStretch,
  recordingFile,
  shotsNotHeld,
  whiteModelNotRight,
  whiteModelProblem,
  type StagedScene,
} from '../shared/workspace/white-model.js'
import { WEAR } from '../shared/wear.js'
import { madeFiles, madeFrom, noteMaker, sampleOf } from './made-by.js'
import { checkPhysics } from './physics-check.js'
import { placeNotes } from './scene-store.js'
import { brokenChanges, causesOf, changesOf, reviewScene } from './scene-review.js'
import {
  askBeforeNext,
  filmHolds,
  letGo,
  lookAt,
  notedBefore,
  planIn,
  reviewFilm,
  reviewPlan,
  reviewWords,
  shotText,
  wrongWith,
  type FilmScene,
  type Plan,
} from './film-review.js'
import type { Judge } from './judging.js'
import { fileSeconds, filesIn, hear, listModels, priceText, beingJudged, waitingTasks } from './gateway.js'
import type { Tool } from './agent-tools.js'
import { askedOnce } from './asked-once.js'
import { loadRecords } from './chat-log.js'
import { wavSeconds, type SpokenLine } from './voice.js'

// What the film tools need from the app: the open project's scenes, the window (it renders and encodes video), the
// gateway key and the interface text.
export interface Studio {
  // The scene as the 3D view shows it; throws with what is wrong in its file.
  bundle(root: string, sceneId: string): SceneBundle
  // A complete scene file to learn the format from.
  sceneExample(): string
  window(request: WindowRequest): Promise<Uint8Array>
  // Pictures of a page of the project, one for each frame it is told about.
  photographPage(page: string, frames: ShotFrame[], size: { width: number; height: number }): Promise<{ pictures: Uint8Array[]; problems: string[] }>
  // A page written for the user to read, all of it in one picture.
  photographWhole(page: string): Promise<{ picture: Uint8Array; problems: string[] }>
  gatewayKey(): string | null
  // The file a line without one is read out from, by the computer's own voice.
  speak(root: string, line: SpokenLine): Promise<string>
  text(key: string, values?: Record<string, string | number>): string
  // A real video of a scene is ready: the window shows it as the scene's newest finished version. null: none is coming
  // any more, so the scene stops saying that one is being generated.
  realVideo(root: string, sceneId: string, file: string | null): void
  // A file of the project goes into the asset library, where the user sees it: `shows`, who or what it is of; `inUse`,
  // it is right and goes into every clip they are in; `base`, it is the one picture the rest of them is drawn from;
  // `state`, how they look in it; `out`, the files of them that are no longer in use.
  addToLibrary(
    root: string,
    item: { file: string; title: string; shows?: string; inUse?: boolean; scenes?: string[]; base?: true; state?: string; out?: string[] },
  ): void
  // Something these files were made from is no longer in use (`is`), or the user takes them as they are.
  outOfDate(root: string, files: string[], is: boolean): void
}

// What the window answers to placeCamera.
const PlacedSchema = z.object({
  placed: z.object({ who: z.string().nullable(), other: z.string().nullable(), camera: CameraSchema, behind: z.array(z.string()) }).nullable(),
  sheet: z.string().nullable(),
})

const tool = <T extends z.ZodType>(
  name: string,
  description: string,
  args: T,
  run: (a: z.infer<T>, signal: AbortSignal) => Promise<string> | string,
): Tool => ({
  name,
  description,
  inputSchema: z.toJSONSchema(args),
  run: async (raw, signal) => {
    const parsed = args.safeParse(raw)
    if (!parsed.success) return { text: z.prettifyError(parsed.error), error: true }
    return { text: await run(parsed.data, signal) }
  },
})

const write = (root: string, file: string, bytes: Uint8Array): string => {
  mkdirSync(dirname(join(root, file)), { recursive: true })
  writeFileSync(join(root, file), bytes)
  return file
}

// Where a picture or clip with the white model's outlines on it is kept: named after it, so whether it has been held
// against the white model can be told from its name.
const comparedFile = (file: string, at?: number): string => `renders/compared/${basename(file).replace(/\.\w+$/, '')}${at === undefined ? '' : `-${at}`}.jpg`

// What the white-model player shows, so an agent plans a scene for it without reading ForeLens's own program.
const HOW_SCENES_ARE_DRAWN = [
  'How ForeLens draws a scene (the white model):',
  '- The user watches the preview: people walk, run, sit, crouch, lie and talk as they are told to, a hand goes to what it reaches for, holds or works on, and ordinary things look like what they are, lit by the scene\'s "lights". The white-model and depth videos record_video makes for the video model show the same places, paths, timing and cameras with a person as a pillar with a long beak pointing where they face, since a video model copies the stiff motion of a figure with limbs, and a thing in its real form in one colour, so that a chair shows where its back is. Either way a person is as tall as the prefab and its clips make them (walk, sit, read, stand…). Place and move the character, and never build a body out of props.',
  '- When a clip with its own height starts (clipHeights, such as sit), the body lowers or rises to it smoothly over the first second of the clip. That height is measured from the floor: a person sitting on something keeps the y they walk at and overlaps the seat named in the clip\'s "on". Raising them by the seat\'s height shows them standing on it. What they wear or carry on their body goes down with them.',
  '- Sitting down, lying down and getting up are one clip each, with "on" naming the thing and its point: ForeLens works out all of it, the way to the front of the seat and round it, the turn of the back towards it, coming down onto it, and on getting up the way forward off it. Write no "go" or "move" for any of that, and leave room in front of a seat for someone to stand (0.35 m), as one pulls a chair out from a table.',
  '- A thing never moves by itself: its "go" or "move" names in "by" who moves it, with which hands, and at which point of the thing (a handle, a backrest, a rim). ForeLens puts the hand there from the first frame the thing moves to the last; the person has to be there by then, within reach, so the movement starts "after" their way there. The one who moves it goes along with it when it goes further than an arm. For a machine (an automatic door, a door closer, a fan), leave "by" out and give the reason in "waivers".',
  "- A prop is its prefab's size, facing +Z; its states and attachments (held in a hand, put on a table) are drawn. A prefab whose name ends in one of these words (reading-chair, lobby-table) is drawn as one, any size: " +
    LOOKS.join(', ') +
    '. Any other is a block; "look" in the prefab names one of them for a prefab called something else. "glass": true in a prefab makes a pane of it, such as a glass door: who stands behind it is seen. A door is drawn with one handle on each side, at its point "handle" when the prefab has one, so build none for it. A point lies on one side of a thing: a hand that takes a door on both sides, one after the other, needs a point for each ("handle", "handle-inside").',
  '- A thing that is attached stays on that point until its next attach or its attach\'s "endFrame", whatever its own moves say; from then on it is where its last "move" key puts it, or at its start position when it has none. To put a thing down, attach it to a point of what it is put on (such as a table\'s "top"), or give the attach an "endFrame" and a "move" key at that frame where the thing then lies. The "frame" of a move key is counted from the start of the scene.',
  '- A model listed in "models" (.glb) is drawn as its geometry, fixed where it is placed: its own animations do not play and tracks cannot move it. Something that has to move is an entity.',
  '- "lights" light the preview, so the user sees the scene in the mood agreed for the film: set them from the scene\'s light in your instructions, usually one "ambient", a "sun" (daylight, moonlight) or a "spot" through a window, and a "lamp" at each fitting that is on. With none, the preview is lit by soft daylight. The white-model video is always lit evenly, so the light still belongs in the prompt and the reference pictures the real video is generated from; a fitting that is seen is also a prop, such as a lamp or a lit sign.',
  '- A camera that moves (orbit, push in, pull out, pan, crane, follow, zoom) is one camera with "moves": [{"frame", "position", "target", "focalLength" (only where the lens changes)}, …], at least two, frames going up on the scene\'s own count. It passes smoothly through them and holds still before the first and after the last; an arc wants a key every 30 to 45 degrees. "position" and "target" are still given and are where the first key is. One continuous move is one camera and one shot: the storyboard shows a card and the preview a thumbnail for each.',
  '- "sounds" is what is heard, each on its track (dialogue, narration, sfx, music), starting at "startFrame" or "with"/"after" an action. A line of dialogue or narration is {"id", "track", "speaker" (as named in the script; left out for a narrator), "voice" ("female" or "male"), "text" (the exact words of the script), "startFrame"}: the timeline shows the words, and ForeLens reads them out in a stand-in voice of the computer, at no cost, as soon as the file is saved. "file" is for a recorded or generated clip, copied into audio/ (.wav, .mp3, .m4a, .flac, .ogg; letters, digits, - and _ in its name). A line keeps its "text" beside its "file"; when the words change, take the "file" out so the new words are heard.',
  "- The scene file, this tool, check_scene and record_video are everything needed to build and check a scene; ForeLens's own program files are not part of the project.",
].join('\n')

// Every field a scene file and a prefab file may hold, from the same rules the files are read by.
const fields = (schema: z.ZodType): string => JSON.stringify(z.toJSONSchema(schema, { io: 'input' })).replaceAll(',"maximum":9007199254740991', '')
export const sceneFields = (): string =>
  `Every field of a scene file (JSON Schema):\n${fields(SceneFileSchema)}\n\nEvery field of a prefab file, world/prefabs/<name>.json (JSON Schema; "size" is width, height and depth in metres):\n${fields(PrefabSchema)}\n\nEvery field of a place file, world/places/<place>.json (JSON Schema):\n${fields(PlaceFileSchema)}`

// When every action with an id takes place, worked out from what it starts after and how fast it goes.
export function actionFrames(b: SceneBundle): string {
  const lines = Object.entries(b.written.scene.tracks).flatMap(([entity, track]) => {
    const timed = track.flatMap((o) =>
      o.id && b.spans[o.id] ? [`${o.id} (${o.op}) ${b.spans[o.id]!.startFrame}-${Math.max(b.spans[o.id]!.startFrame, b.spans[o.id]!.endFrame - 1)}`] : [],
    )
    return timed.length > 0 ? [`- ${entity}: ${timed.join(', ')}`] : []
  })
  return lines.length > 0 ? ['Actions, in frames:', ...lines].join('\n') : 'Actions: none with an id.'
}

const Point = z.tuple([z.number(), z.number(), z.number()])

// The people and things of a scene by the colour they have in its white-model video, for the prompt to say who is who.
export function whoIsWhichColor(b: SceneBundle): string {
  const ids = Object.keys(b.scene.entities)
  const colors = entityColors(ids.length)
  return ids
    .map((id, i) => {
      const person = b.scene.entities[id]!.kind === 'character'
      return `${colorName(colors[i]!)} ${person ? 'pillar' : 'shape'}: ${b.names[id] ?? id}`
    })
    .join('; ')
}

// The reference files of a video, by the list they are given in, and how a prompt names each of them.
const REFERENCES = ['images', 'videos', 'audios'] as const
const referenceFiles = (input: Record<string, unknown>): { mark: string; list: (typeof REFERENCES)[number]; n: number; file: string }[] =>
  REFERENCES.flatMap((list) =>
    (Array.isArray(input[list]) ? (input[list] as unknown[]) : []).map((file, i) => ({ mark: `{{ref:${list}:${i + 1}}}`, list, n: i + 1, file: String(file) })),
  )

// Reference files the prompt says nothing about: the model would have to guess who or what they show.
export const unnamedReferences = (input: Record<string, unknown>): string[] =>
  (input['prompt'] ? referenceFiles(input) : []).filter((r) => !String(input['prompt']).includes(r.mark)).map((r) => `${r.mark} (${r.file})`)

// A name for everything of a scene that its white-model video shows, another one as soon as any of it changes.
// ponytail: a model file exchanged under the same name goes unseen; hash the .glb files when crews do that.
export const sceneMark = ({ fps, width, height, scene, cameras, cut, shapes, room, models }: SceneBundle): string =>
  createHash('sha256')
    .update(JSON.stringify({ fps, width, height, scene, cameras, cut, shapes, room, models }, (key, value: unknown) => (key === 'madeBy' ? undefined : value)))
    .digest('hex')
    .slice(0, 8)

const problemsIn = (b: SceneBundle): number => checkPhysics(b).problems.filter((p) => !p.waiver).length

const staged = (root: string, b: SceneBundle, id: string): StagedScene => ({
  id,
  mark: sceneMark(b),
  problems: problemsIn(b),
  broken: brokenChanges(root, id, sceneMark(b)),
  seconds: b.scene.lengthFrames / b.fps,
  mixed: b.cut.shots.some((s) => s.madeBy === 'code'),
})

// The input of a clip's full size, with what the gateway reckons its price by; throws when the clip cannot be brought to it.
function finalInput(root: string, model: string, input: Record<string, unknown>, wanted: string | undefined): Record<string, unknown> {
  const file = String(input['draft'] ?? '').replace(/^\.?\//, '')
  if (!sampleOf(root, file))
    throw new Error(
      `Give in \`draft\` the file of the clip to bring to its full size, as it was generated (generated/….mp4)${file ? `; ${file} is no sample` : ''}.`,
    )
  if (!wanted)
    throw new Error(
      `The full size of ${file} is the same clip and costs several times as much, so it is made only when the user has asked for it, and never on your own. Say in \`full_size_wanted\` what they said.`,
    )
  if (Date.now() - statSync(join(root, file)).mtimeMs > SAMPLE_DAYS * 86_400_000)
    throw new Error(
      `${file} is older than ${SAMPLE_DAYS} days, and the model keeps no sample longer: it can only be generated again, which gives another clip. Tell the user.`,
    )
  const read = madeFrom(root, file)
    .filter((f) => /\.(mp4|mov)$/i.test(f))
    .reduce((sum, f) => sum + fileSeconds(root, f), 0)
  return {
    ...input,
    draft: file,
    duration: Math.round(fileSeconds(root, file)),
    ...(model === FINAL_OF[STORY_VIDEO] ? { video_seconds: Math.ceil(read) } : {}),
  }
}

// Why a clip is not checked yet: shots of it nobody held against the white model. Null for any other file.
export function notHeldYet(studio: Studio, root: string, file: string): string | null {
  const stretch = madeOfStretch(madeFrom(root, file))
  if (!stretch) return null
  const stem = `${basename(file).replace(/\.\w+$/, '')}-`
  const folder = join(root, 'renders/compared')
  const at = (existsSync(folder) ? readdirSync(folder) : [])
    .filter((f) => f.startsWith(stem))
    .map((f) => Number(f.slice(stem.length).replace(/\.jpg$/, '')))
    .filter(Number.isFinite)
  const b = studio.bundle(root, stretch.scene)
  const open = shotsNotHeld(resolveSegments(b.cut, b.scene.lengthFrames), stretch, at, b.fps)
  return open.length > 0
    ? `${file} has not been held against its white model in ${open.join(', ')}. Have the one who made it call photograph_shot for each of these shots, with the clip as \`over\` and \`at\` a second inside the shot, open every picture and look whether people stand where the red lines are, at that distance and size, seen from that side. What does not is mended.`
    : null
}

// Whether a clip made from a white model was held against it in every shot. A scene that is gone has none to hold it to.
function heldClip(studio: Studio, root: string, made: Made): boolean {
  if (!madeOfStretch(made.from ?? [])) return false
  try {
    return notHeldYet(studio, root, made.file) === null
  } catch {
    return true
  }
}

// The names of the people standing in a scene's set; none when the scene has no set yet.
function namesInSet(studio: Studio, root: string, sceneId: string): string[] {
  try {
    const b = studio.bundle(root, sceneId)
    return Object.keys(b.scene.entities).map((id) => b.names[id] ?? id)
  } catch {
    return []
  }
}

// Whether a scene has a set with cameras, which a picture of it can be held against.
function hasCameras(studio: Studio, root: string, sceneId: string): boolean {
  try {
    return studio.bundle(root, sceneId).cameras.length > 0
  } catch {
    return false
  }
}

// The asset library in words: under each name its pictures and voice, and which of them the clips are made from.
export function libraryText(library: Library): string {
  const groups = new Map<string, string[]>()
  const others: string[] = []
  for (const a of library.assets) {
    const name = subjectOf(a)
    const file = a.url ? fileOf(a.url) : (a.path ?? null)
    if (name === null) {
      if (file) others.push(`- ${file} (${a.media}, ${a.source === 'user' ? 'given by the user' : 'made here'}): ${a.label}`)
      continue
    }
    const lines = groups.get(name) ?? [
      `${name} (${isPlace(library, name) ? 'place' : isCharacter(library, name) ? 'character' : 'thing'})${a.label === name ? '' : `: ${a.label.replace(`${name}: `, '')}`}`,
    ]
    if (file)
      lines.push(
        `  - ${file}${a.media === 'audio' ? ' (voice)' : ''}: ${a.step === 'ready' ? 'in use' : 'not in use'}${a.media === 'image' && baseOf(library, name) === file ? ', base picture' : ''}${a.state ? `, as "${a.state}"` : ''}`,
      )
    groups.set(name, lines)
  }
  for (const s of library.scenes)
    for (const x of s.states ?? [])
      groups
        .get(x.name)
        ?.push(
          `  - in scene "${s.title}"${x.shots ? `, shots ${x.shots.join(', ')}` : ''}: as "${x.state}"${x.of ? `, drawn from "${x.of}"` : ''}${x.pictured === false ? ', needs no picture of its own' : ''}; changes: ${x.changes}; stays: ${x.stays}`,
        )
  const speakers = speakersIn(
    library,
    library.scenes.map((s) => s.id),
  )
  const has = (name: string, media: 'image' | 'audio'): boolean => library.assets.some((a) => a.url && a.media === media && subjectOf(a) === name)
  const named = [...groups].map(([name, lines]) =>
    [
      ...lines,
      ...(has(name, 'image') ? [] : ['  - no picture yet']),
      ...(speakers.includes(name) && !has(name, 'audio') ? ['  - has lines in the script, no voice yet'] : []),
    ].join('\n'),
  )
  return [
    ...(named.length > 0 ? named : ['The film has no characters, places or things yet.']),
    ...(others.length > 0 ? [`Other files:\n${others.join('\n')}`] : []),
  ].join('\n')
}

// The people of a scene whose name is not that of a character with an actor: the user would see them under another name
// than in the list of actors. Empty when there are none.
export function strangers(b: SceneBundle, records: unknown): string {
  const { agents } = z
    .object({ agents: z.array(z.object({ boundEntityId: z.string().optional() })) })
    .catch({ agents: [] })
    .parse(records)
  const cast = agents.flatMap((a) => a.boundEntityId ?? [])
  const unknown = Object.keys(b.scene.entities).filter((id) => b.scene.entities[id]!.kind === 'character' && !cast.includes(id) && !cast.includes(b.names[id]!))
  if (cast.length === 0 || unknown.length === 0) return ''
  return `Names: ${unknown.map((id) => `"${b.names[id]}" (${id})`).join(', ')} ${unknown.length > 1 ? 'are' : 'is'} not the name of a character with an actor, who are: ${cast.join(', ')}. If one of these is meant, set the entity's "name" to exactly that, in the same script and spelling: it is how ForeLens finds the actor and the name the user reads above the person's head. Someone without an actor, such as a passer-by, keeps a name in the language of the script.\n`
}

// What the video models take: https://docs.byteplus.com/docs/en/modelark/create-video-generation-task-api.md
export function shapeProblem(pictures: { file: string; width: number; height: number }[]): string | null {
  const wrong = pictures.filter(({ width: w, height: h }) => Math.min(w, h) < 300 || Math.max(w, h) > 6000 || w / h < 0.4 || w / h > 2.5)
  if (wrong.length === 0) return null
  return `The video model turns these pictures down: ${wrong.map((p) => `${p.file} (${p.width}x${p.height})`).join(', ')}. Each side has to be 300 to 6000 pixels long, and the width 0.4 to 2.5 times the height. Cut it wider out of the picture it came from, or enlarge it evenly.`
}

async function pictureSizes(root: string, input: Record<string, unknown>): Promise<{ file: string; width: number; height: number }[]> {
  const files = ['image', 'end_image', 'images'].flatMap((name) => input[name]).filter((f): f is string => typeof f === 'string' && !/^[a-z]+:/i.test(f))
  if (files.length === 0) return []
  const { nativeImage } = await import('electron')
  // One it cannot read has no size here, and is left to the model.
  return files.flatMap((file) => {
    const image = nativeImage.createFromPath(resolve(root, file))
    return image.isEmpty() ? [] : [{ file, ...image.getSize() }]
  })
}

function sharedPlace(root: string, scene: string): string {
  const said = placeNotes(
    root,
    scene,
    readLibrary(loadRecords(root)).scenes.map(({ id, title, set }) => ({ id, title, place: set?.name ?? null })),
  )
  return said && `${said}\n`
}

// The movements the user is shown as problems on the timeline, with how to settle each.
function motionProblems(b: SceneBundle, text: Studio['text']): string {
  const open = checkPhysics(b).problems.filter((p) => !p.waiver)
  if (open.length === 0) return 'Movement: no problems.'
  const name = (id: string): string => (b.names[id] ? `${b.names[id]} (${id})` : id)
  const lines = open.map((p) => {
    const round = (n: number | undefined): number => Math.round((n ?? 0) * 100) / 100
    const values = {
      measured: round(p.measured),
      limit: round(p.limit),
      limitMin: round(p.limitMin),
      clip: p.clip ?? '',
      other: p.otherId ? name(p.otherId) : '',
    }
    return `- ${name(p.entityId)}, frames ${p.startFrame}-${p.endFrame}, rule "${p.rule}": ${text(`physics.rule.${p.detail}`)}. ${text(`physics.found.${p.detail}`, values)}. ${text(`physics.limit.${p.detail}`, values)}`
  })
  return [
    `Movement: ${open.length} problems, which the user sees marked on the timeline:`,
    ...lines,
    'Fix the ones that are mistakes. For what is meant (an automatic door, a machine, a person sinking into a cushion), add the reason to the scene file\'s "waivers": {"id", "rule", "entityId", "opId" (the action it is about), "startFrame", "endFrame", "reason" in the user\'s language}.',
  ].join('\n')
}

// Every line as it is heard: when, how long, and what does not fit.
async function spokenLines(b: SceneBundle, root: string, studio: Studio): Promise<string> {
  const lines = await Promise.all(
    b.sounds.flatMap((s) => {
      if (s.track !== 'dialogue' && s.track !== 'narration') return []
      return [
        (async () => {
          const seconds = await (
            s.file ? wavSeconds(join(root, 'audio', s.file)) : studio.speak(root, { text: s.text!, speaker: s.speaker, voice: s.voice }).then(wavSeconds)
          ).catch((e: unknown) => String(e))
          return { s, seconds, end: typeof seconds === 'number' ? s.startFrame + Math.ceil(seconds * b.fps) : null }
        })(),
      ]
    }),
  )
  if (lines.length === 0) return 'Lines: none on the timeline; the dialogue and narration of the script belong there.'
  lines.sort((x, y) => x.s.startFrame - y.s.startFrame)
  return [
    'Lines:',
    ...lines.map(({ s, seconds, end }, i) => {
      const over = lines
        .slice(0, i)
        .filter((l) => l.end !== null && l.end > s.startFrame)
        .map((l) => l.s.id)
      return `- ${s.id} (${s.track}${s.speaker ? `, ${s.speaker}` : ''}) ${end === null ? `from frame ${s.startFrame}, length not known${typeof seconds === 'string' ? `: ${seconds}` : ''}` : `frames ${s.startFrame}-${end - 1}`}${s.file ? '' : ', stand-in voice'}: ${s.text ?? s.file}${end !== null && end > b.scene.lengthFrames ? ` — CUT OFF: the scene ends at frame ${b.scene.lengthFrames}` : ''}${over.length > 0 ? ` — starts while ${over.join(', ')} is still being said` : ''}`
    }),
  ].join('\n')
}

// Why nothing can be built on the plan of these scenes yet; null when somebody has judged it as it stands, which is done
// here when nobody has.
async function planProblem(root: string, ids: string[], judge: Judge, signal: AbortSignal): Promise<string | null> {
  const { open } = await reviewPlan(root, planIn(loadRecords(root), ids), judge, [], signal, true)
  return open
    ? `The words of the plan leave open what this would be made from. Somebody who did not write it found:\n${open}\nThe plan is the director's to write: when you are not the director, pass this on word for word, with ask_director or in your report, and go on once it is settled.`
    : null
}

// Sheets of nine pictures each, put into the project; their paths, each with what it shows.
async function sheets<T>(
  keep: (file: string, bytes: Uint8Array) => string,
  stem: string,
  moments: T[],
  shoot: (nine: T[]) => Promise<Uint8Array>,
  name: (m: T) => string,
): Promise<string[]> {
  const made: string[] = []
  for (let i = 0; i < moments.length; i += 9) {
    const nine = moments.slice(i, i + 9)
    made.push(`${keep(`${stem}-${i / 9 + 1}.jpg`, await shoot(nine))} (${nine.map(name).join(', ')}, left to right, then down)`)
  }
  return made
}
// So many of them, spread evenly, when there are more.
const spread = (all: number[], most: number): number[] =>
  all.length <= most ? all : Array.from({ length: most }, (_, i) => all[Math.round((i * (all.length - 1)) / (most - 1))]!)
const edges = (segments: { startFrame: number; endFrame: number }[]): number[] =>
  segments.flatMap((x) => [x.startFrame, Math.floor((x.startFrame + x.endFrame) / 2), x.endFrame - 1])

// The files a generation is given, said in words, and pictures of what they hold for somebody who cannot watch a video.
async function givenFiles(
  root: string,
  studio: Studio,
  keep: (file: string, bytes: Uint8Array) => string,
  given: { mark: string; file: string }[],
): Promise<{ files: string[]; pictures: string[] }> {
  const { assets } = readLibrary(loadRecords(root))
  const files: string[] = []
  const pictures: string[] = []
  for (const { mark, file: raw } of given) {
    const file = raw.replace(/^\.?\//, '')
    const of = assets.find((a) => a.url && fileOf(a.url).normalize() === file.normalize())
    const who = of && subjectOf(of)
    const white = madeOfStretch([file])
    if (mediaOf(file) === 'image') pictures.push(file)
    if (white) {
      const b = studio.bundle(root, white.scene)
      const segments = resolveSegments(b.cut, b.scene.lengthFrames).filter((x) => x.startFrame < white.to && x.endFrame > white.from)
      const shown = spread(edges(segments), 27)
      pictures.push(
        ...(await sheets(
          keep,
          `renders/${white.scene}/words`,
          shown,
          (frames) => studio.window({ kind: 'whiteFrames', root, sceneId: white.scene, frames }),
          (f) => `${((f - white.from) / b.fps).toFixed(1)} s`,
        )),
      )
      files.push(`${mark} ${file}: the white-model video of the scene. In it: ${whoIsWhichColor(b)}`)
    } else
      files.push(
        `${mark} ${file}${who ? `: ${mediaOf(file) === 'audio' ? 'the voice' : 'a picture'} of ${who}; here it is ${roleOf(readLibrary(loadRecords(root)), file)}` : ''}`,
      )
  }
  return { files, pictures }
}

// What is heard in a file; null when there is no sound in it.
async function heardIn(root: string, studio: Studio, file: string, by: { key: string; agentId: string }): Promise<string | null> {
  const own = mediaOf(file) === 'audio' && /\.(wav|mp3)$/i.exec(file)?.[1]?.toLowerCase()
  const bytes = own ? readFileSync(join(root, file)) : await studio.window({ kind: 'takeSound', root, file, from: 0, to: null }).catch(() => null)
  return (
    bytes &&
    (await hear(
      root,
      by.key,
      { bytes, format: own === 'mp3' ? 'mp3' : 'wav' },
      { agentId: by.agentId, title: studio.text('gen.heard', { file: titleOf(file) }) },
    ))
  )
}

// Sheets of a clip's pictures at these seconds.
const clipSheets = (
  root: string,
  studio: Studio,
  keep: (file: string, bytes: Uint8Array) => string,
  stem: string,
  file: string,
  moments: number[],
): Promise<string[]> =>
  sheets(
    keep,
    stem,
    moments,
    async (nine) => {
      const taken: Uint8Array[] = []
      for (const at of nine) taken.push(await studio.window({ kind: 'takeFrame', root, file, at }))
      return studio.window({ kind: 'sheetOf', root, pictures: taken })
    },
    (at) => `${at} s`,
  )

// Pictures of the clips of the same scene that one made from these files is cut to, each with what it is.
async function besideIt(
  root: string,
  studio: Studio,
  keep: (file: string, bytes: Uint8Array) => string,
  from: string[],
  but: string[] = [],
): Promise<string[]> {
  const stretch = madeOfStretch(from.map((f) => f.replace(/^\.?\//, '')))
  if (!stretch) return []
  const { fps } = studio.bundle(root, stretch.scene)
  const pictures: string[] = []
  for (const { file, side, at } of clipsBeside(stretch, madeFiles(root), but)) {
    if (!existsSync(join(root, file))) continue
    const last = fileSeconds(root, file) - 1 / fps
    // From the cut away, a second apart: something may be hidden or turned from the camera right at it.
    const moments = [0, 1, 2]
      .map((s) => at / fps + (side === 'before' ? -s : s))
      .filter((t) => t >= 0 && t <= last)
      .map((t) => Math.round(t * 100) / 100)
      .sort((x, y) => x - y)
    const taken = await clipSheets(root, studio, keep, `renders/looked/${basename(file).replace(/\.\w+$/, '')}-${side}`, file, moments)
    pictures.push(...taken.map((p) => `${p}: not this clip but the one of the same scene it is cut to, right ${side} it`))
  }
  return pictures
}

export interface MadeThing {
  title: string
  prompt: string
  from: string[]
  scenes: string[]
  scene?: string | undefined
  shows?: string | undefined
}
// What several tries are tries of. A picture of one moment of a scene is painted over the still of it, and is told by
// that still whatever each try is called; a still that shows something else since is another subject.
const STILL = /^renders\/[^/]+\/[^/]+-frame-\d+\.jpg$/
export function subjectOfMade(root: string, m: Pick<MadeThing, 'title' | 'scene' | 'shows' | 'from'>, media: string): string {
  const still = media === 'image' && !m.scene && !m.shows ? m.from.find((f) => STILL.test(f) && existsSync(join(root, f))) : undefined
  if (still)
    return `moment ${still} ${createHash('sha256')
      .update(readFileSync(join(root, still)))
      .digest('hex')
      .slice(0, 8)}`
  return `${media} ${m.scene ?? m.shows ?? m.title}`
}

// Has somebody who did not make it look at and read what is heard of what came back, and says what they found, in the
// words of a report. Nothing for the full size of a clip that was looked at as a sample.
export async function lookAtMade(
  root: string,
  studio: Studio,
  judge: Judge,
  made: MadeThing,
  saved: string[],
  by: { key: string; agentId: string },
): Promise<string> {
  const media = saved.map(mediaOf).find((m) => m === 'video' || m === 'image' || m === 'audio')
  const files = saved.filter((f) => mediaOf(f) === media)
  if (!media || !made.prompt) return ''
  const keep = (file: string, bytes: Uint8Array): string => write(root, file, bytes)
  const text = (key: string): string => studio.text(key)
  try {
    const pictures: string[] = media === 'image' ? [...files] : []
    const shots: string[] = []
    const causes: string[] = []
    let unheard = ''
    const heard: string[] = []
    if (media !== 'image')
      for (const file of files) {
        const words = await heardIn(root, studio, file, by).catch((error: unknown) => {
          unheard = `\n${studio.text('gen.looked.unheard', { reason: error instanceof Error ? error.message : String(error) })}`
          return ''
        })
        if (words !== '') heard.push(words ?? 'Nothing: it has no sound.')
      }
    for (const file of media === 'video' ? files : []) {
      const stem = `renders/looked/${basename(file).replace(/\.\w+$/, '')}`
      const seconds = fileSeconds(root, file)
      const stretch = madeOfStretch(made.from)
      const b = stretch && studio.bundle(root, stretch.scene)
      const fps = b?.fps ?? 24
      // The scene as it was when the clip was made; changed since, it says nothing about the clip.
      const same = !!b && made.from.some((f) => f.includes('-white') && f.endsWith(`-${sceneMark(b)}.mp4`))
      const start = stretch?.from ?? 0
      const segments = same ? resolveSegments(b.cut, b.scene.lengthFrames).filter((x) => x.startFrame < stretch!.to && x.endFrame > start) : []
      const second = (frame: number): number => Math.min(Math.max(0, frame - start) / fps, seconds - 1 / fps)
      const changes = same ? changesOf(b).changes.filter((c) => c.frames[0]! >= start && c.frames[0]! < stretch!.to) : []
      const half = Array.from({ length: Math.ceil(seconds * 2) }, (_, i) => i / 2)
      const moments = [...new Set([...half, ...changes.flatMap((c) => c.frames.map(second))].map((at) => Math.round(at * 100) / 100))]
        .sort((x, y) => x - y)
        .filter((at, i, all) => at < seconds && (i === 0 || at - all[i - 1]! > 0.08))
      pictures.push(...(await clipSheets(root, studio, keep, stem, file, spread(moments, 63))))
      if (same) {
        for (const frame of edges(segments)) {
          const at = Math.round(second(frame) * 100) / 100
          pictures.push(
            `${keep(comparedFile(file, at), await studio.window({ kind: 'photographShot', root, sceneId: stretch!.scene, camera: null, frame, over: file, at }))} (${at} s: the white model at the left, the clip with its outlines in red at the right)`,
          )
        }
        causes.push(...causesOf(root, stretch!.scene, b))
      }
      shots.push(
        ...(segments.length > 0
          ? segments.map((x, i) => `Shot ${i + 1} of the clip, ${second(x.startFrame).toFixed(1)}-${second(x.endFrame).toFixed(1)} s.`)
          : ['The clip.']),
      )
    }
    // A sound nobody could listen to cannot be judged.
    if (media === 'audio' && heard.length === 0) return unheard.trim()
    // Every picture of one person or place shows the same one.
    const library = readLibrary(loadRecords(root))
    const beside = media === 'image' && made.shows ? picturesInUse(library, made.shows).filter((f) => !files.includes(f) && !made.from.includes(f)) : []
    const base = made.shows ? baseOf(library, made.shows) : null
    const given = [...new Set([...(base && media === 'image' ? [base] : []), ...made.from.filter((f) => mediaOf(f) === 'image'), ...beside])]
      .filter((f) => !files.includes(f))
      .map((file) => ({ mark: '', file }))
    const called = made.scene && library.scenes.find((s) => s.id === made.scene)?.title
    const { open, left } = await lookAt(
      root,
      {
        subject: subjectOfMade(root, made, media),
        cast: !!made.shows,
        title: made.shows ?? called ?? made.title,
        files,
        prompt: made.prompt,
        pictures,
        heard: heard.length > 0 ? heard.join('\n\n') : null,
        given: [...(await givenFiles(root, studio, keep, given)).files, ...(media === 'video' ? await besideIt(root, studio, keep, made.from, files) : [])],
        plan: planIn(loadRecords(root), made.scenes),
        shots,
        causes,
      },
      judge,
    )
    const points = left ? left.split(/\n(?=- \[)/) : []
    const major = points.filter((p) => !p.startsWith('- [minor]')).join('\n')
    const minor = points.filter((p) => p.startsWith('- [minor]')).length
    const before = called ? notedBefore(root, called) : ''
    const parts = [
      open ? `${text('gen.looked.wrong')}\n${weighed(open, text)}` : points.length === 0 && text('gen.looked.right'),
      major && `${text(media === 'image' && made.shows ? 'gen.looked.picture' : 'gen.looked.small')}\n${weighed(major, text)}`,
      minor > 0 && studio.text('gen.looked.minor', { count: minor }),
      before && `${text('gen.looked.before')}\n${weighed(before, text)}`,
    ].filter(Boolean)
    return `${parts.join('\n\n')}${unheard}`
  } catch (error) {
    return studio.text('gen.looked.failed', { reason: error instanceof Error ? error.message : String(error) })
  }
}

// Faults as the user reads them too. The question each was found with is the judge's, in English; what was found says
// itself where it is, in the user's language.
const weighed = (points: string, text: Studio['text']): string =>
  points.replace(/^- \[(severe|major|minor)\].*\n +/gm, (_, w: string) => `- **${text(`review.weight.${w}`)}** `)

// The finished video each scene is seen with in the film, in order; `file` is null for one that has none yet.
export function filmFiles(records: unknown): { id: string; title: string; file: string | null }[] {
  const kept = z
    .object({ scenes: z.array(z.object({ id: z.string(), title: z.string() })), generations: z.array(GenerationSchema).default([]) })
    .safeParse(records)
  if (!kept.success) return []
  return kept.data.scenes.map(({ id, title }) => {
    const delivered = kept.data.generations.filter(
      (g) => g.target.kind === 'scene' && g.target.sceneId === id && g.mode === 'delivery' && g.status === 'ready' && g.videoUrl,
    )
    const newest = delivered.reduce<(typeof delivered)[number] | null>((a, g) => (a && a.version > g.version ? a : g), null)
    return { id, title, file: newest && fileOf(newest.videoUrl!) }
  })
}
// Why these files cannot be used: something they were made from is not in use any more. Null when none is out of date.
function outOfDate(root: string, files: string[], itself = false): string | null {
  const library = readLibrary(loadRecords(root))
  const made = madeFiles(root)
  const old = [...new Set(files.map((f) => f.replace(/^\.?\//, '')))].flatMap((f) => {
    const from = replacedIn(library, made, f, itself)
    return from.length > 0
      ? [
          `- ${f}: ${from.map((x) => `${x.file === f ? 'it' : x.file} is a picture or voice of ${x.name}${x.state ? ` as "${x.state}"` : ''} that is not in use; in use: ${(assetOf(library, x.file)?.media === 'audio' ? voicesInUse(library, x.name) : filesInState(library, x.name, x.state ?? null)).join(', ') || baseOf(library, x.name) || 'none'}`).join('; ')}`,
        ]
      : []
  })
  return old.length > 0
    ? `Out of date:\n${old.join('\n')}\nBeside what is made from the pictures in use now, it would show another person, place or thing. Make it again from those, beginning with the first step (\`trace\` lists them), or, when the user has said that it is good as it is, put that down with accept_result.`
    : null
}

// Pictures nobody can tell the origin of: neither given by the user, nor made with a tool here, nor said where they were
// cut from.
const ofUnknownOrigin = (root: string, files: string[]): string[] => {
  const known = new Map(madeFiles(root).map((m) => [m.file, m.from]))
  const { assets } = readLibrary(loadRecords(root))
  return files
    .map((f) => f.replace(/^\.?\//, ''))
    .filter(
      (f) =>
        !/^[a-z]+:/i.test(f) && !/^(assets|generated)\//.test(f) && known.get(f) === undefined && !assets.some((a) => a.base && a.url && fileOf(a.url) === f),
    )
}

// Where a file that something was found wrong with comes from, and what else was made from the same: a fault is mended at
// the step it came in at, and everything that rests on that step with it. Empty when nothing was found.
export function affectedBy(root: string, files: string[]): string {
  const wrong = files.filter((f) => wrongWith(root, f, true))
  if (wrong.length === 0) return ''
  const library = readLibrary(loadRecords(root))
  const made = madeFiles(root)
  const from = [...new Set(wrong.flatMap((f) => madeFrom(root, f)))]
  if (from.length === 0) return ''
  const rest = madeOutOf(
    made,
    from.filter((f) => assetOf(library, f)),
  ).filter((f) => !files.includes(f))
  return [
    'It was made from the following. Find the step the fault came in at and mend it there, not further down:',
    ...listedFiles(library, from),
    ...(rest.length > 0
      ? ['When one of the pictures or voices is what is wrong, this was made from them too and is made again with it:', ...listedFiles(library, rest)]
      : []),
  ].join('\n')
}

// What was made from words of the plan that are different now, scene by scene; empty when nothing was.
export function restingOn(root: string, before: Plan, now: Plan): string {
  const library = readLibrary(loadRecords(root))
  const made = madeFiles(root)
  const film = before.style !== now.style
  const parts = library.scenes.flatMap((s) => {
    const [was, is] = [before, now].map((p) => p.scenes.find((x) => x.title === s.title))
    if (!was || !is || (!film && JSON.stringify(was) === JSON.stringify(is))) return []
    const files = listedFiles(library, madeForScene(library, made, s.id))
    return files.length > 0 ? [`Scene "${s.title}":\n${files.join('\n')}`] : []
  })
  return parts.length > 0
    ? `${film ? 'The style of the film' : 'What these scenes are made from'} is different now. Made from the words before, in the order it was made; go through it from the first step on, have what no longer fits made again with everything after it, and leave the rest:\n${parts.join('\n')}`
    : ''
}

// Where a file goes in the library, and which files of the same person, place or thing go out of use for it; or why it
// cannot go there. A picture is the base, or was drawn from it.
export function placeInLibrary(
  library: Library,
  made: Made[],
  file: string,
  {
    shows,
    in_use,
    state,
    base,
    because,
  }: { shows?: string | undefined; in_use?: boolean | undefined; state?: string | undefined; base?: true | undefined; because?: string | undefined },
): string | { name: string | null; out: string[]; base?: true; state?: string } {
  const there = assetOf(library, file)
  const name = shows === undefined ? ((there && subjectOf(there)) ?? null) : shows || null
  const as = state ?? there?.state
  const kept = { name, out: [], ...(as === undefined ? {} : { state: as }) }
  if (!name) return base || state ? 'Say in `shows` whom or what it is of.' : { name, out: [] }
  if (state !== undefined && !stateOf(library, name, state))
    return `The plan knows no state "${state}" of ${name}. The director writes it into "states" of the scenes, with what changes and what stays; pass it on.`
  const old = baseOf(library, name)
  if (in_use === undefined) return base ? 'A base picture is in use: say `in_use` too.' : kept
  const sound = /\.(mp3|wav|m4a)$/i.test(file)
  const others = library.assets.filter((a) => a.url && a !== there && a.step === 'ready' && subjectOf(a) === name && a.media === (sound ? 'audio' : 'image'))
  const inState = others.filter((a) => a.state === as).map((a) => fileOf(a.url!))
  const resting = as === undefined ? [] : others.filter((a) => a.state && stateOf(library, name, a.state)?.of === as).map((a) => fileOf(a.url!))
  if (sound) return { ...kept, out: in_use ? inState : [] }
  if (!in_use)
    return file === old && others.length > 0
      ? `${file} is the base picture of ${name}, and the others in use were drawn from it. Put the one that takes its place in use instead, with \`base\` and \`because\`.`
      : { ...kept, out: resting }
  if (file === old)
    return {
      ...kept,
      base: true,
      out: base ? others.filter((a) => !a.state && !madeOutOf(made, [file]).includes(fileOf(a.url!))).map((a) => fileOf(a.url!)) : [],
    }
  const all = others.map((a) => fileOf(a.url!))
  if (base && as !== undefined) return 'A state is never the base picture.'
  if (base && all.length > 0 && !because)
    return `${old ? `${old} is the base picture of ${name}` : `${all.join(', ')} are in use`}. Say in \`because\` why this one takes its place: everything made from what goes out of use is made again with it.`
  if (base || all.length === 0)
    return as === undefined ? { ...kept, base: true, out: all } : `${name} has no base picture in use yet, and "${as}" is drawn from it. Make that first.`
  if (!old) return `Several pictures of ${name} are in use and none is the base: ${all.join(', ')}. Name one first, with \`base\` and \`because\`.`
  const from = made.findLast((m) => m.file === file)?.from ?? []
  const of = as === undefined ? undefined : stateOf(library, name, as)?.of
  const source = of ? filesInState(library, name, of)[0] : old
  if (!source || !from.includes(source))
    return `This picture was not drawn from ${source ?? `${name} as "${of}"`}, so it shows another ${name} in small things nobody asked for. ${madeOutOf(made, [source ?? old]).includes(file) ? 'It is a copy of a copy. ' : ''}Make it again with generate, with ${source ?? old} in \`images\` and what changes in the words. When you cut it out of that file yourself, say so in \`cut_from\`; when it is to be the base picture from now on, say \`base\` and \`because\`.`
  return { ...kept, out: as === undefined ? [] : [...inState, ...resting] }
}

// Why the film cannot be called finished yet; null as long as scenes are still to be made, and once it was judged whole.
export function filmNotJudged(root: string): string | null {
  const files = filmFiles(loadRecords(root)).flatMap((s) => s.file ?? [])
  if (files.length === 0 || files.length < filmFiles(loadRecords(root)).length || filmHolds(root, files)) return null
  return 'Every scene has its video, and nobody has judged the film as a whole yet, or what they found is not mended. Call review_film, have what it finds mended, and then mark the last rows done.'
}

// The tools of an agent that shoots and makes. `make`: `submit` generates at once; left
// out for a background job, which has no chat to show it in.
const FILE_INPUTS = ['images', 'image', 'end_image', 'videos', 'video', 'audios', 'audio', 'max_images']

export function filmTools(
  root: string,
  studio: Studio,
  agentId: string,
  judge: Judge,
  make?: { submit(generation: GenerationRequest, signal: AbortSignal): Promise<string> | void },
): Tool[] {
  // `from`: the files of the project it is made from; none for what ForeLens draws from the scene.
  const keep = (file: string, bytes: Uint8Array, from: string[] = []): string => {
    noteMaker(
      root,
      file,
      agentId,
      from.map((f) => f.replace(/^\.?\//, '')),
    )
    return write(root, file, bytes)
  }
  const tools: Tool[] = [
    tool(
      'scene_format',
      'How ForeLens draws a scene, every field a scene file and a prefab file may hold, and a complete scene file (a sample scene with people, props, actions on tracks, cameras and an edit version) to learn the format of scenes/<scene id>/scene.json from.',
      z.object({}),
      () => `${HOW_SCENES_ARE_DRAWN}\n\n${sceneFields()}\n\nA complete scene file:\n${studio.sceneExample()}`,
    ),
    tool(
      'check_scene',
      'Reads a scene file as the 3D view does and says what is wrong with it, or sums it up: length, cameras, the shots of the final cut and every action with their frames, the spoken lines with how long each takes, and the movements the user is shown as problems. Run it after every change to a scene file.',
      z.object({ scene: z.string().describe('The scene id') }),
      async ({ scene }) => {
        const b = studio.bundle(root, scene)
        const shots = b.cut.shots.map(
          (s, i) =>
            `${s.shotId} (camera ${s.cameraId}, made by ${s.madeBy === 'code' ? 'code: render_shot' : 'a video model'}) frames ${s.startFrame}-${(b.cut.shots[i + 1]?.startFrame ?? b.scene.lengthFrames) - 1}`,
        )
        return `Scene ${scene} is valid: ${b.scene.lengthFrames} frames at ${b.fps} fps, ${b.width}x${b.height}. Cameras: ${b.cameras.map((c) => (c.moves ? `${c.id} (moves, frames ${c.moves[0]!.frame}-${c.moves.at(-1)!.frame})` : c.id)).join(', ') || 'none'}. Final cut shots:\n${shots.join('\n')}\n${actionFrames(b)}\n${await spokenLines(b, root, studio)}\n${strangers(b, loadRecords(root))}${sharedPlace(root, scene)}${motionProblems(b, studio.text)}`
      },
    ),
    tool(
      'review_scene',
      'Has someone who did not build the scene judge whether it could have been filmed for real. ForeLens lists every change in it (each thing or person that moves, turns, sits, is taken, let go, opened or reached for) with where everything is as it begins and ends, and a fresh agent finds the cause of each and says which could not happen this way, and what would mend it; it also holds every planned shot against what the white model shows. ForeLens brings that agent itself: nobody has to be found or asked for it. Call it when check_scene has nothing open and the scene plays as it should; it takes a few minutes, and waits for the answer. A scene is judged once: only what could not happen, or contradicts the plan, is sent back, and what you change then goes on without a second look. The whole white-model video is recorded, and a clip generated, only from a scene with nothing of that kind open. What it says of the causes is what the prompt of the video tells.',
      z.object({
        scene: z.string(),
        meant: z
          .array(z.string().min(1))
          .default([])
          .describe('What goes against nature because the story wants it, each with the reason, such as a ghost that opens the door; nothing else'),
      }),
      async ({ scene, meant }, signal) => {
        const b = studio.bundle(root, scene)
        const open = problemsIn(b)
        if (open > 0) throw new Error(`check_scene has ${open} open for ${scene}; mend those first`)
        const unsettled = await planProblem(root, [scene], judge, signal)
        if (unsettled) throw new Error(unsettled)
        return reviewScene({
          root,
          sceneId: scene,
          title: planIn(loadRecords(root), [scene]).scenes[0]?.title ?? scene,
          mark: sceneMark(b),
          bundle: b,
          meant,
          planned: planIn(loadRecords(root), [scene]).scenes.flatMap((s) => s.shots.map(shotText)),
          judge,
          signal,
          pictures: async (frames) => {
            const files: string[] = []
            for (let i = 0; i < frames.length; i += 9)
              files.push(
                keep(
                  `renders/${scene}/review-${i / 9 + 1}.jpg`,
                  await studio.window({ kind: 'whiteFrames', root, sceneId: scene, frames: frames.slice(i, i + 9) }),
                ),
              )
            return files
          },
        })
      },
    ),
    tool(
      'record_video',
      'Records a scene as white-model video or depth video (near is white, far is black), through one camera or along the final cut, whole or a stretch of it, into renders/<scene>/. The white-model video is what the real video is generated from. A depth video is recorded only when the user asks for one: given to the video model it adds nothing to the white model, makes every second cost half as much again and can turn people into the bare shapes it shows. The answer says which colour each person and thing has in the white model. The file is named after the scene as it is now: after any change to the scene, record it again.',
      z.object({
        scene: z.string(),
        camera: z.string().optional().describe('A camera id; left out, the final cut'),
        kind: z.enum(['white', 'depth']),
        from: z.number().int().nonnegative().optional().describe('The first frame, when only a stretch is wanted, such as one shot'),
        to: z.number().int().positive().optional().describe('The frame after the last one'),
      }),
      async ({ scene, camera, kind, from = 0, to }) => {
        const b = studio.bundle(root, scene)
        const end = to ?? b.scene.lengthFrames
        if (from >= end || end > b.scene.lengthFrames)
          throw new Error(`frames ${from} to ${end} are not a stretch of this scene, which has ${b.scene.lengthFrames} frames`)
        // What the user is asked to agree to, and what a clip is made from.
        if (kind === 'white' && !camera && from === 0 && end === b.scene.lengthFrames) {
          const problem = whiteModelNotRight([staged(root, b, scene)])
          if (problem) throw new Error(problem)
        }
        const bytes = await studio.window({ kind: 'recordVideo', root, sceneId: scene, camera: camera ?? null, depth: kind === 'depth', from, to: end })
        const stretch = from > 0 || end < b.scene.lengthFrames ? `-${from}-${end}` : ''
        const file = keep(recordingFile(scene, camera, kind, stretch, sceneMark(b)), bytes)
        const earlier =
          kind === 'white'
            ? madeFiles(root).filter((m) => madeOfStretch(m.from ?? [])?.scene === scene && !m.from!.some((f) => f.endsWith(`-${sceneMark(b)}.mp4`)))
            : []
        const before =
          earlier.length > 0
            ? `\nMade from the scene as it was before its last change; see for each whether what changed is seen in it, and have those made again:\n${listedFiles(
                readLibrary(loadRecords(root)),
                earlier.map((m) => m.file),
              ).join('\n')}`
            : ''
        return `Recorded ${file}: ${((end - from) / b.fps).toFixed(1)} seconds, ${b.width}x${b.height}.${kind === 'white' ? ` In it, those in the picture are: ${whoIsWhichColor(b)}.${before}` : ''}`
      },
    ),
    tool(
      'render_shot',
      'Renders one shot of the final cut to video from a web page you write, at the film\'s picture size and frame rate and exactly as long as the shot, into renders/<scene>/<shot>-code.mp4. It costs nothing. First give 6 to 8 seconds of the shot in `at`, among them the first and last picture and every moment something appears, changes or is gone: they come back together on one sheet, without a video. Look at it, mend the page, and look again until it is right; then render the shot. For shots whose "madeBy" is "code": titles and credits, data and maps, screens of phones and computers, a product turning, abstract effects, flat 2D animation when that is the film\'s style; also words or graphics over a generated clip.\n' +
        "The page is one .html file in the project folder (shots/<scene>/<shot>.html) that fills the whole picture. It defines window.renderFrame = async (at) => {…}, which ForeLens calls once for every frame and waits for; the picture is taken when it returns. Everything drawn has to follow from `at`, never from a clock, a timer or Math.random. `at` is { frame, frames, seconds, fps, width, height, sceneFrame, camera: { position, target, fov (vertical, degrees) }, things: { <entity id>: { position, quaternion } } }: the scene's camera and the places of its people and things on that frame, in metres, y up; use that camera when the shot has to line up with the scene. CSS animations and <video> elements are set to the shot's time by themselves.\n" +
        'Three.js comes with ForeLens: import * as THREE from "three", and "three/addons/…" for its loaders and effects; make its renderer with preserveDrawingBuffer: true. Pictures, fonts, models and clips are loaded from the project folder by path (/models/cup.glb, /generated/a.mp4); nothing can be loaded from the network, so save what is needed in the project first. Words are read in passing: at least 5.5% of the picture\'s height tall (60 px at 1080p), a title larger, in a strong contrast to what is behind them, clear of the outer 5% of the picture, and still long enough to be read twice. To put words over a generated clip, make that clip a full-picture <video muted> behind them and give it as `sound` too.',
      z.object({
        scene: z.string(),
        shot: z.string().describe('The shot id in the final cut'),
        page: z.string().describe('The .html file in the project folder'),
        sound: z
          .string()
          .optional()
          .describe('A sound or video file in the project folder that is heard with the shot from its first frame on; left out, the shot is silent'),
        at: z
          .array(z.number().nonnegative())
          .min(1)
          .max(12)
          .optional()
          .describe('Seconds of the shot to look at on one sheet, before it is rendered; left out, the whole shot is rendered to video'),
      }),
      async ({ scene, shot, page, sound, at }) => {
        const b = studio.bundle(root, scene)
        if (!/\.html?$/i.test(page) || !existsSync(join(root, page))) throw new Error(`there is no page ${page} in the project folder`)
        const frames = shotFrames(b, shotOf(b, shot))
        const name = `renders/${scene}/${shot.replace(/[^\w-]/g, '_')}-code`
        const logged = (problems: string[]): string => (problems.length > 0 ? `\nThe page logged:\n${problems.join('\n')}` : '')
        if (at) {
          const wanted = [...new Set(at.map((s) => Math.min(Math.round(s * b.fps), frames.length - 1)))].sort((x, y) => x - y)
          const { pictures, problems } = await studio.photographPage(
            page,
            wanted.map((f) => frames[f]!),
            { width: b.width, height: b.height },
          )
          return `Took ${keep(`${name}-sheet.jpg`, await studio.window({ kind: 'sheetOf', root, pictures }))}: seconds ${wanted.map((f) => (f / b.fps).toFixed(2)).join(', ')} of ${(frames.length / b.fps).toFixed(1)}, left to right, then down.${logged(problems)}`
        }
        const { pictures, problems } = await studio.photographPage(page, frames, { width: b.width, height: b.height })
        const file = keep(`${name}.mp4`, await studio.window({ kind: 'encodePictures', root, pictures, fps: b.fps, sound: sound ?? null }))
        studio.addToLibrary(root, { file, title: `${studio.text('made.code')} · ${shot}`, scenes: [scene] })
        const stills = [0, Math.floor(pictures.length / 2), pictures.length - 1].map((i, n) => keep(`${name}-${n + 1}.jpg`, pictures[i]!))
        return `Rendered ${file}: ${pictures.length} frames, ${(pictures.length / b.fps).toFixed(1)} seconds, ${b.width}x${b.height}. Its first, middle and last frame, to look at: ${stills.join(', ')}.${logged(problems)}\nplace_real_video puts it into the scene, with the clips of the other shots in shot order.`
      },
    ),
    tool(
      'photograph_page',
      'One picture of a page you wrote for the user to read (pages/<name>.html), all of it from top to bottom as ForeLens shows it, with what in it could not be loaded. Look at it before you link the page: the skill is explain-on-a-page.',
      z.object({ page: z.string().describe('The .html file in the project folder') }),
      async ({ page }) => {
        if (viewedAs(page) !== 'page' || !existsSync(join(root, page)))
          throw new Error(`there is no page ${page} in the project folder; pages for the user go into pages/`)
        const { picture, problems } = await studio.photographWhole(page)
        noteMaker(root, page, agentId)
        return `Took ${write(root, `.forelens/pages/${titleOf(page)}.jpg`, picture)}.${problems.length > 0 ? `\nThe page logged:\n${problems.join('\n')}` : ''}`
      },
    ),
    tool(
      'photograph_set',
      "Two stills of a scene's set without its people, as the preview shows it, from high in the two corners that see the most of it, into renders/<scene>/. The pictures of the place are painted over them (the reference-pictures skill).",
      z.object({
        scene: z.string(),
        views: z
          .array(z.object({ from: Point, at: Point }))
          .length(2)
          .optional()
          .describe('Where to stand and look, in metres as in the scene file, when the corners chosen by themselves do not show the place well'),
      }),
      async ({ scene, views }) => {
        const b = studio.bundle(root, scene)
        const files: string[] = []
        for (const corner of [0, 1] as const)
          files.push(
            keep(
              `renders/${scene}/set-${corner + 1}.jpg`,
              await studio.window({ kind: 'photographSet', root, sceneId: scene, corner, ...(views ? { view: views[corner]! } : {}) }),
            ),
          )
        return `Took ${files.join(' and ')}. The things of this set, as far as they are in the picture: ${
          Object.entries(b.scene.entities)
            .flatMap(([id, e]) => (e.kind === 'character' ? [] : [b.names[id] ?? id]))
            .join(', ') || 'none'
        }.`
      },
    ),
    tool(
      'photograph_shot',
      "One still of a scene through a shot's camera at one frame, into renders/<scene>/: what a first or last frame, or any picture of that moment, is painted over, so that everything stands where the scene has it, at its size. With `over`, a picture made of that moment, or a clip at second `at`, comes back beside the white model, with the outlines of the white model drawn over it in red, so you see what stands elsewhere, is another size or faces another way, and who is in front of what. It costs nothing: do it with every generated frame before a video is made from it, and with every finished clip.",
      z.object({
        scene: z.string(),
        frame: z.number().int().nonnegative(),
        camera: z.string().optional().describe('A camera id; left out, the one on air at that frame'),
        over: z.string().optional().describe('A picture or a clip in the project folder'),
        at: z.number().nonnegative().optional().describe('The second of the clip; left out, its last picture'),
      }),
      async ({ scene, frame, camera, over, at }) => {
        const b = studio.bundle(root, scene)
        if (frame >= b.scene.lengthFrames) throw new Error(`this scene has ${b.scene.lengthFrames} frames`)
        const bytes = await studio.window({ kind: 'photographShot', root, sceneId: scene, camera: camera ?? null, frame, over: over ?? null, at: at ?? null })
        const file = keep(
          over ? comparedFile(over, mediaOf(over) === 'video' ? at : undefined) : `renders/${scene}/${camera ?? 'cut'}-frame-${frame}.jpg`,
          bytes,
        )
        return over
          ? `Took ${file}. Open it and look: where the red lines and the picture part, or somebody is in front of a thing that covers them in the white model at the left, it is the picture that is wrong.`
          : `Took ${file}.`
      },
    ),
    tool(
      'place_camera',
      'Works out where the camera stands to film a shot of the final cut as one of the shots that come with ForeLens (shots.md of the storyboard skill), round the people as they stand and move in this scene and past what is in the way, and takes six pictures through it. It answers with the camera as the scene file has it; nothing is changed until you write that into the scene. Begin a camera with it and adjust it to the set and the shot; when the user has picked a shot themself, this is the very picture they picked, so keep it.',
      z.object({
        scene: z.string(),
        shot: z.string().describe('The id of a shot of the final cut (shotId)'),
        as: z.enum(SHOT_LIBRARY.filter((s) => s.place).map((s) => s.id)).describe('The id of the shot in shots.md'),
        who: z.string().optional().describe('The id of the person, or of the thing, it is of; left out, whoever is most seen in the shot now'),
        other: z
          .string()
          .optional()
          .describe('In a shot of two, the other one: whose shoulder it is, who is looked at, where a whip pan begins; left out, whoever is nearest'),
      }),
      async ({ scene, shot, as, who, other }) => {
        const b = studio.bundle(root, scene)
        if (!b.cut.shots.some((s) => s.shotId === shot))
          throw new Error(`the final cut has no shot ${shot}; it has ${b.cut.shots.map((s) => s.shotId).join(', ')}`)
        for (const id of [who, other])
          if (id !== undefined && !b.scene.entities[id]) throw new Error(`there is no ${id} in this scene; it has ${Object.keys(b.scene.entities).join(', ')}`)
        const { placed, sheet } = PlacedSchema.parse(
          JSON.parse(
            Buffer.from(
              await studio.window({ kind: 'placeCamera', root, sceneId: scene, shotId: shot, library: as, who: who ?? null, other: other ?? null }),
            ).toString(),
          ),
        )
        if (!placed) throw new Error(`${as} needs ${['over-shoulder', 'face-to-face'].includes(as) ? 'two people' : 'somebody'} in the scene`)
        const file = sheet === null ? null : keep(`renders/${scene}/${shot}-as-${as}.jpg`, Buffer.from(sheet, 'base64'))
        const { behind, camera } = placed
        const used = b.cut.shots.filter((s) => s.cameraId === camera.id)
        return [
          `${as}, of ${placed.who ?? 'the place'}${placed.other && ['over-shoulder', 'face-to-face', 'point-of-view', 'whip-pan'].includes(as) ? ` and ${placed.other}` : ''}.${file ? ` Six pictures from its beginning to its end: ${file}. Look at them.` : ''}`,
          behind.length > 0
            ? `From the best place there is, this still stands in the way: ${behind.join(', ')}. Move it, or choose another shot.`
            : 'Nothing stands in the way.',
          ...(used.length > 1 ? [`Camera ${camera.id} films ${used.map((s) => s.shotId).join(', ')} too: give this shot a camera of its own.`] : []),
          'The camera:',
          JSON.stringify(camera),
        ].join('\n')
      },
    ),
    tool(
      'take_frame',
      'Takes one picture out of a clip of the project, at a second of it or its last one, into renders/frames/: the moment a next shot goes on from. It costs nothing.',
      z.object({
        file: z.string().describe('A video file in the project folder'),
        at: z.number().nonnegative().optional().describe('Seconds; left out, its last picture'),
      }),
      async ({ file, at }) =>
        `Took ${keep(`renders/frames/${basename(file).replace(/\.\w+$/, '')}-${at ?? 'last'}.jpg`, await studio.window({ kind: 'takeFrame', root, file, at: at ?? null }), [file])}.`,
    ),
    tool(
      'take_from_library',
      'Puts the picture of a costume, hat, bag or hairstyle that comes with ForeLens into the project, for `images` when the person who wears it is drawn: on one sheet from the front, the side and the back. Its id, names and words are in costumes.md or hairstyles.md of the art-direction skill. It costs nothing.',
      z.object({ id: z.string().describe('Its id in costumes.md or hairstyles.md') }),
      async ({ id }) => {
        const shelf = (['costume', 'hair'] as const).find((s) => WEAR[s].all.some((x) => x.id === id))
        if (!shelf)
          throw new Error(
            `There is no "${id}". Search costumes.md or hairstyles.md of the art-direction skill for a word of it; the id is the bold word at the start of a line.`,
          )
        const file = keep(`assets/${shelf === 'costume' ? 'costumes' : 'hairstyles'}/${id}.jpg`, await studio.window({ kind: 'wearPicture', shelf, id }))
        return `Took ${file}: ${WEAR[shelf].all.find((x) => x.id === id)!.look}.`
      },
    ),
    tool(
      'library',
      'The asset library the user sees: every character, place and thing of the film with its pictures, the voice of each character, which of them are in use, that is, go into every clip, and the other files, those the user gave and those made here.',
      z.object({}),
      () => libraryText(readLibrary(loadRecords(root))),
    ),
    tool(
      'add_to_library',
      "Keeps the asset library in order, which is your work and not the user's: puts a file of the project folder into it, says who or what a picture shows or whose voice a sound is, corrects that when it is wrong, and says which one is in use. The user looks at everything here and pins notes on what they want different. Pictures and clips made with generate are there by themselves.",
      z.object({
        file: z.string().describe('Its path in the project folder'),
        title: z.string().min(1).max(60).describe("What it is, in the user's language"),
        cut_from: z
          .string()
          .optional()
          .describe(
            'For a file you made yourself out of another one of the project, by cropping, resizing or taking a part: that file. Without it nobody can tell where it comes from, and nothing can be made from it',
          ),
        state: z
          .string()
          .optional()
          .describe('How they look or sound in it, when that is not as on their base picture: a state the plan names. generate puts it down by itself'),
        base: z
          .literal(true)
          .optional()
          .describe(
            'This is their base picture, the one everything else of them is drawn from. The first one put in use is it by itself; say it to name one where several are in use, or to exchange it, with `because`',
          ),
        because: z.string().min(1).optional().describe('Why another picture becomes the base: what the user said, or what is wrong in the old one'),
        shows: z
          .string()
          .optional()
          .describe(
            'The character, place or thing it is a picture of, or the character whose voice it is, named exactly as `library` has it; an empty string when it shows none of them. Left out, that stays as it is',
          ),
        in_use: z
          .boolean()
          .optional()
          .describe(
            'true once you have opened this picture and it is right against the script and the style: from then on it goes into every clip they are in, and takes the place of the one before of the same state. false when it is no longer wanted, such as after a note of the user',
          ),
      }),
      ({ file, ...rest }) => {
        const path = relative(root, resolve(root, file)).split(sep).join('/')
        if (path.startsWith('..') || !existsSync(join(root, path))) throw new Error(`there is no ${file} in the project folder; copy it there first`)
        const made = madeFiles(root)
        const before = made.find((m) => m.file === path)
        const cut = rest.cut_from?.replace(/^\.?\//, '')
        if (cut && !existsSync(join(root, cut))) throw new Error(`there is no ${cut} in the project folder`)
        const library = readLibrary(loadRecords(root))
        const place = placeInLibrary(library, cut ? [...made, { file: path, from: [cut] }] : made, path, rest)
        if (typeof place === 'string') throw new Error(place)
        if (cut || (!before && !path.startsWith('assets/'))) noteMaker(root, path, agentId, cut ? [cut] : undefined)
        const { name, out, ...kept } = place
        const rests = out.length > 0 ? madeOutOf(made, out).filter((f) => f !== path) : []
        const affected = listedFiles(library, rests)
        studio.addToLibrary(root, {
          file: path,
          title: rest.title,
          ...(rest.shows === undefined ? {} : { shows: rest.shows }),
          ...(rest.in_use === undefined ? {} : { inUse: rest.in_use, out }),
          ...kept,
        })
        if (rests.length > 0) studio.outOfDate(root, rests, true)
        const sound = /\.(mp3|wav|m4a)$/i.test(path)
        return [
          `${path} is in the asset library${name ? ` as ${sound ? 'the voice' : kept.base ? 'the base picture' : 'a picture'} of ${name}${kept.state ? ` as "${kept.state}"` : ''}` : ''}${rest.in_use ? ', in use' : ''}.`,
          ...(out.length > 0 ? [`No longer in use: ${out.join(', ')}.`] : []),
          ...(affected.length > 0
            ? [
                `Out of date with that, since it was made from what is no longer in use; none of it can be used or joined into the film any more:\n${affected.join('\n')}\nMake again what the film still needs of it, in this order: the pictures, then the clips, scene by scene. Before the first clip, tell the user in a sentence what changed and which scenes are made again because of it.`,
              ]
            : []),
        ].join('\n')
      },
    ),
    tool(
      'trace',
      'Says where something comes from, step by step back to the base picture, the recording and the words it was made from, and everything that was made from it since, scene by scene. Call it before you change anything: for every note of the user and every fault somebody found, it tells at which step the fault came in, which is where it is mended, and what else rests on that step, which is all made again with it. It costs nothing.',
      z.object({ of: z.string().min(1).describe('A file of the project, the name of a character, place or thing as `library` has it, or a scene id') }),
      ({ of }) => {
        const library = readLibrary(loadRecords(root))
        const made = madeFiles(root)
        const scene = library.scenes.find((s) => s.id === of || s.title === of)
        if (scene)
          return `Made of scene "${scene.title}", and to be looked at when anything in it changes, in the order it was made:\n${listedFiles(library, madeForScene(library, made, scene.id)).join('\n') || '- nothing yet'}`
        const files = [...picturesInUse(library, of), ...voicesInUse(library, of)]
        if (files.length > 0) return files.map((f) => traced(library, made, f)).join('\n\n')
        return traced(library, made, of.replace(/^\.?\//, ''))
      },
    ),
    tool(
      'accept_result',
      'Puts down that the user takes a picture, clip or sound as it is, although the one who looked at it found something wrong with it: nothing holds it back any more. Only when the user has said so themself.',
      z.object({
        file: z.string().describe('Its path in the project folder'),
        user_said: z.string().min(1).describe('What the user said, in their own words'),
      }),
      ({ file: raw }) => {
        const file = raw.replace(/^\.?\//, '')
        const old = replacedIn(readLibrary(loadRecords(root)), madeFiles(root), file).length > 0
        if (old) {
          noteMaker(root, file, agentId, undefined, undefined, true)
          studio.outOfDate(root, [file], false)
        }
        return letGo(root, file) || old ? `${file} is taken as it is.` : `Nothing holds ${file} back.`
      },
    ),
    tool(
      'review_film',
      'Has somebody who took no part in it judge the finished film as a whole, as its first viewer: the joins from scene to scene, whether people, voices, places and style stay the same, sound, music, pace, words on the screen, and whether the story is understood. It needs the finished video of every scene, and is called once they are all there and each is right by itself. It takes a few minutes and judges again when a scene has a new video.',
      z.object({
        meant: z
          .array(z.string().min(1))
          .default([])
          .describe('What is meant to be so, each with the reason, such as a character who looks different after ten years'),
      }),
      async ({ meant }, signal) => {
        const scenes = filmFiles(loadRecords(root))
        const without = scenes.filter((s) => !s.file)
        const old = outOfDate(
          root,
          scenes.flatMap((s) => s.file ?? []),
        )
        if (old) throw new Error(old)
        if (scenes.length === 0 || without.length > 0)
          throw new Error(`There is no finished video yet of: ${without.map((s) => s.title).join(', ') || 'any scene'}.`)
        const plan = planIn(loadRecords(root))
        const key = studio.gatewayKey()
        const film: FilmScene[] = []
        for (const [i, s] of scenes.entries()) {
          const file = s.file!
          const seconds = fileSeconds(root, file)
          const last = Math.max(0, seconds - 0.1)
          const moments = [...new Set(Array.from({ length: 9 }, (_, n) => Math.round(((last * n) / 8) * 100) / 100))]
          film.push({
            title: s.title,
            file,
            seconds,
            pictures: await clipSheets(root, studio, keep, `renders/looked/film-${i + 1}`, file, moments),
            heard: key ? await heardIn(root, studio, file, { key, agentId }) : null,
            script: plan.scenes[i]?.script ?? '',
          })
        }
        const { open, left } = await reviewFilm(root, plan, film, judge, meant, signal)
        if (!open)
          return `The film holds together.${left ? ` Small things, for the user to know:\n${left}` : ''} Put it to the user as an awaiting_user row of the task table: they watch it whole in ForeLens and agree, or say what to change.`
        return `The film does not hold together yet:\n${open}\nHave each mended where it comes from by the agent whose work it is, and call review_film again.`
      },
    ),
    tool(
      'list_models',
      "The models ForeLens makes films with, each with its job and its price; there are no others to choose from. A price is the gateway's estimate (what is charged can differ with resolution or reference media); Which way of generating fits which job is in the ways-to-generate skill: read it before you choose. Each model is listed with the files it takes: `images` are references, `image` is the first frame of a video or the picture worked on, `end_image` the last frame, `max_images` a set of related pictures in one call; one that takes none works from words alone. Take the one for the job, then call this again with `model` to read the parameters it takes, their limits and defaults, before you fill in its input.",
      z.object({
        modality: z.enum(['image', 'video', 'audio', 'three_d']).optional(),
        model: z.string().optional().describe('One model id: the answer is its parameters and rules'),
      }),
      async ({ modality, model }) => {
        const models = await listModels()
        const one = models.find((m) => m.id === model)
        if (model)
          return (
            modelProblem(model) ??
            (one
              ? `${one.id} (${one.modality}): ${priceText(one)}\nParameters:\n${JSON.stringify(one.input_schema ?? 'not published')}`
              : `The gateway does not offer ${model} now.`)
          )
        return models
          .filter((m) => Object.hasOwn(FILM_MODELS, m.id) && (!modality || m.modality === modality))
          .map(
            (m) =>
              `${m.id} (${m.modality}; takes ${FILE_INPUTS.filter((name) => m.input_schema?.properties?.[name]).join(', ') || 'words only'}): ${priceText(m)}. For ${FILM_MODELS[m.id]}`,
          )
          .join('\n')
      },
    ),
    tool(
      'take_sound',
      'Takes what is heard in a sound or video file of the project, from one second to another, into a WAV file in audio/: a stretch where a character speaks alone, to be their voice, or the whole sound of a clip, to have it taken apart. It costs nothing.',
      z.object({
        file: z.string().describe('A sound or video file in the project folder'),
        name: z.string().min(1).max(60).describe("What it is, in the user's language; the file is named after it"),
        from: z.number().nonnegative().default(0).describe('Seconds'),
        to: z.number().positive().optional().describe('Seconds; left out, to its end'),
      }),
      async ({ file, name, from, to }) => {
        const out = keep(
          `audio/${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'sound'}-${Date.now()}.wav`,
          await studio.window({ kind: 'takeSound', root, file, from, to: to ?? null }),
          [file],
        )
        return `Took ${out}.`
      },
    ),
    tool(
      'place_real_video',
      "Joins the clips of a scene made shot by shot, generated or rendered by code, in the order of its shots, into the scene's real video and shows it as the scene's newest finished version (the finished view, 成品, and the film). The clips keep their own sound; `sounds` lays more under it, such as music that runs on over the cuts or an effect that is missing. The voices-and-sound skill says when.",
      z.object({
        scene: z.string(),
        clips: z
          .array(
            z.union([
              z.string(),
              z.object({
                file: z.string(),
                from: z.number().nonnegative().optional().describe('Seconds of the clip; left out, its beginning'),
                to: z.number().positive().optional().describe('Seconds of the clip; left out, its end'),
              }),
            ]),
          )
          .min(1)
          .describe('Files in the project folder, in shot order; as an object, only that part of the clip is used'),
        sounds: z
          .array(
            z.object({
              file: z.string().describe('A sound or video file in the project folder'),
              at: z.number().nonnegative().default(0).describe('The second of the finished video it starts at'),
              volume: z.number().min(0).max(4).default(1).describe('How loud: 1 as it is, 0.5 half'),
            }),
          )
          .default([]),
        own_sound: z
          .boolean()
          .default(true)
          .describe("false: the clips' own sound is left out, when `sounds` holds the parts of it that stay (its voices and effects without its music)"),
      }),
      async ({ scene, clips, sounds, own_sound }) => {
        const old = outOfDate(root, [...clips.map((c) => (typeof c === 'string' ? c : c.file)), ...sounds.map((x) => x.file)])
        if (old) throw new Error(old)
        const bytes = await studio.window({
          kind: 'joinVideos',
          root,
          clips: clips.map((c) => (typeof c === 'string' ? { file: c } : c)),
          ownSound: own_sound,
          sounds,
        })
        const file = keep(`renders/${scene}/real-${Date.now()}.mp4`, bytes, [
          ...clips.map((c) => (typeof c === 'string' ? c : c.file)),
          ...sounds.map((x) => x.file),
        ])
        const called = readLibrary(loadRecords(root)).scenes.find((s) => s.id === scene)?.title ?? scene
        studio.addToLibrary(root, { file, title: `${studio.text('made.real')} · ${called}`, scenes: [scene] })
        studio.realVideo(root, scene, file)
        return `Placed ${file} as the real video of scene ${scene}.`
      },
    ),
  ]
  if (!make) return tools
  return [
    ...tools,
    tool(
      'generate',
      'Generates with a model of the gateway: images, video, audio. It starts at once and asks the user nothing: they look at the result and pin notes on it, and you mend what they name. It is paid for, so call it when the input is ready and every check before it is done, one call per clip. Files in the input may be given as paths in the project folder (renders/…, generated/…, models/…); they are uploaded for the model. The files in `images`, `videos` and `audios` are named in the prompt by their place: {{ref:images:1}} is the first of `images`. What the prompt leaves open the model makes up, so the words have to settle everything that matters, every turn, look, step and reach with its direction where it is first named (over which shoulder, to which side of the picture), and for a body what carries its weight, how each leg, arm and hand is held and what it touches, how the head is turned and where the eyes look, and what each person feels at that moment with what shows it in eyes, brow, mouth, breath, hands and voice, calm included (the reference-pictures skill, "The words settle it"): it is turned down when `feelings` or the prompt leaves out anyone seen or heard. The ways-to-generate skill says which way of generating fits. A clip in which anyone or any place of the film is seen is made with seedance-2.5-text-to-video from the white-model video, and is turned down until check_scene has nothing open, review_scene has nothing open for the scene as it is now, and that recording is in `videos`. Follow the reference-pictures skill for a picture of a character, place or thing, and the voices-and-sound skill for a character\'s voice and for music. A video needs the picture in use of everyone and every place seen in it and the voice in use of everyone who has a line in it, and is turned down without; so is a scene cut into pieces that fits in one clip, a second scene before the clip of the first has been held against its white model in every shot, and a clip made again without saying what was wrong. Follow the seedance-video-prompt skill for a Seedance video. Before a video is submitted ForeLens has somebody who did not write the prompt judge it once, which takes some minutes: only what contradicts itself or cannot happen is sent back, and once you have changed it, it goes through. A picture or a sound is submitted at once and looked at when it is there. Until this call has answered nothing is being generated yet, so do not say that it is; when your reply ends before that, it goes on by itself and the answer comes to you as a new message. ' +
        'The task runs in the background and its report, naming the files saved under generated/, comes back to you as a new message after your reply has ended: do not wait for it in this one. It says too what somebody who did not make it found when they looked at it.',
      z.object({
        title: z.string().min(1).max(60).describe("What is generated, in the user's language"),
        model: z.string().min(1),
        input: z.record(z.string(), z.unknown()).describe("The model's parameters, e.g. prompt, duration, resolution, images, videos"),
        scene: z
          .string()
          .optional()
          .describe(
            'The scene id, when this one clip is the whole real video of that scene: ForeLens puts it in the scene as its newest finished version as soon as it is done. Left out for one shot of several, a picture or a sound',
          ),
        shows: z
          .string()
          .optional()
          .describe(
            'For a picture: the one character, place or thing it is of, named exactly as `library` has it. When they have a base picture, that file goes into `images`, since every other picture of them is drawn from it and from no other',
          ),
        state: z
          .string()
          .optional()
          .describe(
            'With `shows`, for a picture of them in a state of the plan ("states" of a scene: another age, other clothes, hurt, wet, a place after the fire): its name there. Left out for the base picture itself and for another view of the same look',
          ),
        new_base: z
          .string()
          .min(1)
          .optional()
          .describe(
            'With `shows`, only to replace their base picture: what is wrong in it, or what the user said. Everything made from the old one is made again',
          ),
        scenes: z
          .array(z.string())
          .optional()
          .describe(
            "The ids of the scenes it is made for, by which the user finds it in the asset library; a sheet of a character, place or thing needs none. For a video, always: all the scenes it shows any part of. Empty only when nobody, no place and no line of the film is in it, or for the recording of a character's voice",
          ),
        without_white_model: z
          .string()
          .min(1)
          .optional()
          .describe(
            "Only when the user themself asked for this clip to be made without the white model, after you told them what that means: camera, paths and timing are then the model's own, and so are faces and voices unless pictures carry them. What they said, in their words. Never your own choice",
          ),
        again: z
          .string()
          .min(1)
          .optional()
          .describe(
            "For a scene that has a clip already: what is wrong with it, which step that comes from and what you changed there, in the user's language. For a picture of a moment that has been painted twice with nothing severe left: what the user wants different in it, or which picture it is made from has changed since",
          ),
        full_size_wanted: z
          .string()
          .min(1)
          .optional()
          .describe('Only for the full size of a sample: what the user said when they asked for it larger, in their words. Never your own choice'),
        not_seen: z
          .array(z.string())
          .optional()
          .describe('Characters, places or things of those scenes that are not to be seen in it, and characters the prompt only speaks of'),
        feelings: z
          .array(
            z.object({
              name: z.string().min(1).describe('Who, named exactly as in the script'),
              shot: z
                .number()
                .int()
                .positive()
                .optional()
                .describe(
                  'The planned shot it is for, counted from 1; for a clip that is a whole scene (`scene`), one entry for every shot of its "acting" and everyone in it',
                ),
              words: z.string().min(1).describe('The piece of the prompt that says what they feel there and what shows it, exactly as it stands in the prompt'),
            }),
          )
          .optional()
          .describe('Always, for a picture, a video and a sound alike: what everyone seen or heard in it feels, calm included. Empty only when nobody is'),
      }),
      (made, signal) =>
        askedOnce(root, made.title, async () => {
          const {
            title,
            model,
            input: asked,
            scene,
            shows,
            not_seen = [],
            state,
            new_base: anew,
            without_white_model: free,
            full_size_wanted: wanted,
            again,
            feelings,
          } = made
          if (scene) studio.bundle(root, scene)
          const wrong = modelProblem(model)
          if (wrong) throw new Error(wrong)
          const key = studio.gatewayKey()
          if (!key) return studio.text('gen.noKey')
          const records = loadRecords(root)
          // A picture of a state is for the scenes the plan has it in.
          const inState = state
            ? readLibrary(records)
                .scenes.filter((s) => s.states?.some((x) => x.name === shows && x.state === state))
                .map((s) => s.id)
            : []
          const scenes = made.scenes ?? (scene ? [scene] : inState.length > 0 ? inState : undefined)
          // Every clip is a sample first, which the user sees before its full size is paid for.
          const input = isFinal(model) ? finalInput(root, model, asked, wanted) : model in FINAL_OF ? { ...asked, draft: true, resolution: '480p' } : asked
          const unnamed = unnamedReferences(input)
          if (unnamed.length > 0)
            throw new Error(
              `the prompt does not say what these files are for: ${unnamed.join(', ')}. Name each of them in the prompt with who or what it shows and what to take from it, or leave it out.`,
            )
          const gone = FILE_INPUTS.flatMap((name) => input[name]).filter(
            (f): f is string => typeof f === 'string' && !/^[a-z]+:/i.test(f) && !existsSync(resolve(root, f)),
          )
          const early = FILE_INPUTS.flatMap((name) => input[name]).filter(
            (f): f is string => typeof f === 'string' && beingJudged(root).includes(f.replace(/^\.?\//, '')),
          )
          if (early.length > 0)
            throw new Error(`Somebody who did not make it is still looking at ${early.join(', ')}. Their report comes by itself; make nothing from it before.`)
          // A picture or clip found wrong is wrong in everything made from it.
          const faulty = FILE_INPUTS.flatMap((name) => input[name])
            .filter((f): f is string => typeof f === 'string')
            .map((f) => f.replace(/^\.?\//, ''))
            .flatMap((f) => (wrongWith(root, f) ? [`${f}:\n${wrongWith(root, f)}`] : []))
          if (faulty.length > 0)
            throw new Error(
              `Somebody who did not make them found these wrong, and what is wrong in them would be wrong in what is made from them:\n${faulty.join('\n')}\nMake them again first, or, when the user has said that one is good as it is, put that down with accept_result.`,
            )
          const files = FILE_INPUTS.flatMap((name) => input[name]).filter((f): f is string => typeof f === 'string')
          const unknown = ofUnknownOrigin(
            root,
            [...FILE_INPUTS.slice(0, 3).flatMap((name) => input[name])].filter((f): f is string => typeof f === 'string'),
          )
          if (unknown.length > 0)
            throw new Error(
              `Nobody can tell where these come from: ${unknown.join(', ')}. For one you cut out of another file, say so with add_to_library (\`cut_from\`); a still of the scene you take again with photograph_shot or photograph_set; anything else is made with generate.`,
            )
          const old = outOfDate(
            root,
            [...files, ...(isFinal(model) ? [String(input['draft'])] : [])].filter(
              (f) => !(anew && shows && picturesOf(readLibrary(records), shows).some((a) => fileOf(a.url!) === f.replace(/^\.?\//, ''))),
            ),
            true,
          )
          const rooted = shows && !isFinal(model) ? drawnFromProblem(readLibrary(records), { shows, state, anew }, input) : null
          if (rooted) throw new Error(rooted)
          if (old) throw new Error(old)
          const draft = isFinal(model) ? wrongWith(root, String(input['draft']), true) : null
          if (draft)
            throw new Error(
              `The full size shows everything the sample shows, and this is still wrong in it:\n${draft}\nMend it and make a new sample first, or, when the user has said that it is good as it is, put that down with accept_result.`,
            )
          if (gone.length > 0) throw new Error(`There is no such file in the project folder: ${gone.join(', ')}.`)
          const listed = (await listModels()).find((m) => m.id === model)
          if (listed?.modality === 'video' && !isFinal(model)) {
            const shapes = shapeProblem(await pictureSizes(root, input))
            if (shapes) throw new Error(shapes)
            if (!scenes) throw new Error('say in `scenes` which scenes this video shows')
            const library = readLibrary(records)
            if (
              scenes.length === 0 &&
              speakersIn(
                library,
                library.scenes.map((s) => s.id),
                String(input['prompt'] ?? ''),
              ).length > 0
            )
              throw new Error('Lines of the script are spoken in this clip, so it belongs to the story: name its scenes in `scenes`.')
            if (scenes.length > 0 && !free) {
              const coming = waitingTasks(root)
                .filter((w) => !w.got)
                .map((w) => ({ file: `${w.id}.mp4`, ...(w.from ? { from: w.from } : {}) }))
              const problem = whiteModelProblem(
                scenes.map((id) => staged(root, studio.bundle(root, id), id)),
                input,
                model,
                [...madeFiles(root), ...coming],
                madeFiles(root)
                  .filter((m) => heldClip(studio, root, m))
                  .map((m) => m.file),
                again,
              )
              if (problem) throw new Error(problem)
            }
            const things =
              scenes.length > 0
                ? thingsIn(
                    library,
                    scenes,
                    scenes.flatMap((id) => namesInSet(studio, root, id)),
                    String(input['prompt'] ?? ''),
                  )
                : []
            const seen = [...new Set([...scenes.flatMap((id) => seenIn(library, id, namesInSet(studio, root, id))), ...things])].filter(
              (name) => !not_seen.includes(name),
            )
            // The user who asked for words alone was told what is lost; everything else is made from the pictures.
            const problem = free && model === WORDS_VIDEO ? null : pictureProblem(library, seen, input, scenes)
            if (problem) throw new Error(problem)
            const silent =
              free && model !== STORY_VIDEO
                ? null
                : voiceProblem(
                    library,
                    speakersIn(library, scenes, String(input['prompt'] ?? '')),
                    input,
                    !!listed.input_schema?.properties?.['audios'],
                    scenes,
                  )
            if (silent) throw new Error(silent)
            const lone = seen.length > 0 ? loneFrames(library, madeFiles(root), input) : []
            if (lone.length > 0)
              throw new Error(
                `${lone.join(', ')} was generated by itself. Shots whose frames know nothing of each other each show another room and other things, and cannot be cut together. Make it again over its own still from photograph_shot, with a finished frame of another shot in this place in \`images\` for what everything looks like, as the ways-to-generate skill says.`,
              )
            const compared = generatedFrames(madeFiles(root), input).map((file) => ({ file, on: comparedFile(file) }))
            const unseen = compared.filter((f) => !existsSync(join(root, f.on)))
            if (unseen.length > 0 && scenes.some((id) => hasCameras(studio, root, id)))
              throw new Error(
                `Not held against the white model yet: ${unseen.map((f) => f.file).join(', ')}. Call photograph_shot with the scene, the frame it shows and the picture as \`over\`, open what comes back, and look at every person and thing: in its place, at its size, turned the right way. A video copies what is wrong in its frame. Make a frame that does not fit again, then call generate.`,
              )
          }
          // A moment of a shot shows the same people and place as every clip.
          if (listed?.modality === 'image' && !shows) {
            const library = readLibrary(records)
            const named = [
              ...(feelings ?? []).map((f) => f.name),
              ...(scenes ?? []).flatMap((id) => library.scenes.find((s) => s.id === id)?.set?.name ?? []),
            ].filter((name) => isCharacter(library, name) || isPlace(library, name))
            const seen = [...new Set([...named, ...(scenes ? thingsIn(library, scenes, [], String(input['prompt'] ?? '')) : [])])].filter(
              (name) => !not_seen.includes(name),
            )
            const problem = pictureProblem(library, seen, input, scenes)
            if (problem) throw new Error(problem)
          }
          if (!isFinal(model)) {
            const library = readLibrary(records)
            // Who stands in the set is known for a clip; for a picture, whom it is of and whom its words name.
            const people =
              listed?.modality === 'video' ? (scenes ?? []).flatMap((id) => seenIn(library, id, namesInSet(studio, root, id))) : shows ? [shows] : []
            const problem = feelingProblem(
              library,
              { scenes: listed?.modality === 'video' ? (scenes ?? []) : [], people, absent: not_seen, whole: scene !== undefined },
              input,
              feelings,
            )
            if (problem) throw new Error(problem)
          }
          let left = ''
          if (!isFinal(model)) {
            const stop = await askBeforeNext(
              root,
              subjectOfMade(root, { title, scene, shows, from: filesIn(root, input) }, listed?.modality ?? 'image'),
              judge,
              signal,
              again,
            )
            if (stop) throw new Error(stop)
            const plan = planIn(records, scenes ?? [])
            const unsettled = await planProblem(root, scenes ?? [], judge, signal)
            if (unsettled) throw new Error(unsettled)
            // A picture or a sound is there sooner than its words are judged, and costs less: it is looked at when it is made.
            if (listed?.modality === 'video') {
              const single = ['image', 'end_image', 'video', 'audio'].flatMap((name) =>
                typeof input[name] === 'string' ? [{ mark: `\`${name}\``, file: input[name] }] : [],
              )
              const sent = [...referenceFiles(input), ...single]
              const given = await givenFiles(root, studio, keep, sent)
              given.pictures.push(
                ...(await besideIt(
                  root,
                  studio,
                  keep,
                  sent.map((x) => x.file),
                )),
              )
              const seen = await reviewWords(
                root,
                {
                  title: shows ?? scene ?? title,
                  called: shows ?? plan.scenes.find((_, i) => scenes?.[i] === scene)?.title,
                  input,
                  ...given,
                  plan,
                  whole: scene !== undefined,
                  causes: free ? [] : (scenes ?? []).flatMap((id) => (hasCameras(studio, root, id) ? causesOf(root, id, studio.bundle(root, id)) : [])),
                },
                judge,
                signal,
              )
              if (seen.open) throw new Error(`${studio.text('gen.words.wrong')}\n${weighed(seen.open, studio.text)}\n\n${studio.text('gen.words.next')}`)
              if (seen.left) left = `\nNoted in the prompt, for when it is written again; nothing waits for it:\n${seen.left}`
            }
          }
          const request: GenerationRequest = {
            title,
            model,
            input,
            ...(scene ? { scene } : {}),
            ...(shows ? { shows } : {}),
            ...(state ? { state } : {}),
            ...(scenes ? { scenes } : {}),
          }
          // Asked for in a turn that is over, it is one piece of work with its judging, and has one report.
          signal.throwIfAborted()
          const report = make.submit(request, signal)
          if (report) return report
          return `"${title}" is being generated. Its report, naming the files, comes to you as a new message once this reply of yours has ended: do not wait or check for it here, and do not call generate again for it. The user sees that it is being made, and sees the result by itself. End your reply; there is nothing for them to confirm.${left}`
        }),
    ),
  ]
}
