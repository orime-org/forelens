import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { z } from 'zod'
import { resolveSegments } from '../shared/edit-version.js'
import type { ShotFrame } from '../shared/shot-page.js'
import type { WindowRequest } from '../shared/window-request.js'
import type { GenerationRequest, Step } from '../shared/workspace/records.js'
import type { SceneBundle } from '../shared/scene-file.js'
import type { SubtitleLine } from '../shared/subtitles.js'
import type { Library } from '../shared/workspace/pictures.js'
import { standsIn, type Placed } from '../shared/workspace/standing.js'
import { joinedInside, madeOfStretch, shotsNotHeld, type StagedScene } from '../shared/workspace/white-model.js'
import { madeFrom } from './made-by.js'
import { checkPhysics } from './physics-check.js'
import { brokenChanges } from './scene-review.js'
import { reviewPlan } from './film-review.js'
import { planIn } from './plan.js'
import { countOpen } from './counting.js'
import { picturesOpen } from './cuts.js'
import type { Judge } from './judging.js'
import type { ComputerUse } from './computer-use.js'
import type { OutsideFiles } from './outside-files.js'
import type { OutsideTools } from './outside-tools.js'
import type { Tool } from './agent-tools.js'
import { loadRecords } from './chat-log.js'
import type { SpokenLine } from './voice.js'

// What the film tools need from the app: the open project's scenes, the window (it renders and encodes video), the
// gateway key and the interface text.
export interface Studio {
  // The scene as the 3D view shows it; throws with what is wrong in its file.
  bundle(root: string, sceneId: string): SceneBundle
  // A complete scene file to learn the format from.
  sceneExample(): string
  window(request: WindowRequest): Promise<Uint8Array>
  // Pictures of a page of the project, one for each frame it is told about.
  photographPage(
    page: string,
    frames: ShotFrame[],
    size: { width: number; height: number },
    again?: number[],
    open?: ShotFrame[][],
  ): Promise<{
    pictures: Uint8Array[]
    marks: Uint8Array[]
    problems: string[]
    texts: { text: string; frames: number }[]
    clashes: { text: string; frames: number }[]
    unsteady: number[]
    blurred: number
  }>
  // A page written for the user to read, all of it in one picture.
  photographWhole(page: string, height?: number): Promise<{ picture: Uint8Array; problems: string[] }>
  gatewayKey(): string | null
  // The programs and services of others the user has added.
  outside: OutsideTools
  // The other software on this computer.
  computer: ComputerUse
  // Files and folders of the user outside the project.
  outsideFiles: OutsideFiles
  // The file a line without one is read out from, by the computer's own voice.
  speak(root: string, line: SpokenLine): Promise<string>
  text(key: string, values?: Record<string, string | number>): string
  // A real video of a scene is ready: the window shows it as the scene's newest finished version. null: none is coming
  // any more, so the scene stops saying that one is being generated.
  realVideo(root: string, sceneId: string, file: string | null): void
  // Lines of a scene's subtitles, written anew; the other lines stay.
  writeSubtitles(root: string, sceneId: string, lines: SubtitleLine[]): void
  // A file of the project goes into the asset library, where the user sees it: `shows`, who or what it is of; `inUse`,
  // it is right and goes into every clip they are in; `base`, it is the one picture the rest of them is drawn from;
  // `state`, how they look in it; `out`, the files of them that are no longer in use.
  addToLibrary(
    root: string,
    item: { file: string; title: string; shows?: string; inUse?: boolean; scenes?: string[]; base?: true; state?: string; out?: string[] },
  ): void
  // Something these files were made from is no longer in use (`is`), or the user takes them as they are. `rows`: what of it
  // the film still needs, for the task table.
  outOfDate(root: string, files: string[], is: boolean, rows?: Step[]): void
}

export const tool = <T extends z.ZodType>(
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

export const write = (root: string, file: string, bytes: Uint8Array): string => {
  mkdirSync(dirname(join(root, file)), { recursive: true })
  writeFileSync(join(root, file), bytes)
  return file
}

// Where a picture or clip with the white model's outlines on it is kept: named after it, so whether it has been held
// against the white model can be told from its name.
export const comparedFile = (file: string, at?: number): string =>
  `renders/compared/${basename(file).replace(/\.\w+$/, '')}${at === undefined ? '' : `-${at}`}.jpg`

// A name for everything of a scene that its white-model video shows, another one as soon as any of it changes.
// ponytail: a model file exchanged under the same name goes unseen; hash the .glb files when crews do that.
export const sceneMark = ({ fps, width, height, scene, cameras, cut, shapes, room, models, soft, before }: SceneBundle): string =>
  createHash('sha256')
    .update(
      JSON.stringify({ fps, width, height, scene, cameras, cut, shapes, room, models, soft, before }, (key, value: unknown) =>
        key === 'madeBy' || key === 'no' ? undefined : value,
      ),
    )
    .digest('hex')
    .slice(0, 8)

// The name of a recording of it: another one also when the colours in it are given out in another way, since the words of a
// clip say who is who by them.
export const recordingMark = (b: SceneBundle): string =>
  createHash('sha256')
    .update(`${sceneMark(b)} people first`)
    .digest('hex')
    .slice(0, 8)
// Whether a white-model video shows the scene as it is now, whatever its colours.
export const showsNow = (file: string, b: SceneBundle): boolean => [recordingMark(b), sceneMark(b)].some((mark) => file.endsWith(`-${mark}.mp4`))

export const problemsIn = (b: SceneBundle): number => checkPhysics(b).problems.filter((p) => !p.waiver).length

// All that check_scene has open.
export const openIn = (root: string, id: string, b: SceneBundle): number => problemsIn(b) + countOpen(root, id, b).length + picturesOpen(b).length

export const staged = (root: string, b: SceneBundle, id: string): StagedScene => ({
  id,
  mark: recordingMark(b),
  problems: openIn(root, id, b),
  broken: brokenChanges(root, id, sceneMark(b)),
  seconds: b.scene.lengthFrames / b.fps,
  mixed: b.cut.shots.some((s) => s.madeBy === 'code'),
  shots: resolveSegments(b.cut, b.scene.lengthFrames),
  fps: b.fps,
})

// Why the parts of a scene's real video cannot be laid one after the other: two of them meet inside a shot.
// ponytail: only parts of clips made from the white model say where in the scene they are; whoever watches the film looks
// at every other join (CUTS_IN_FILM).
export function joinsInside(
  root: string,
  scene: string,
  b: SceneBundle,
  clips: (string | { file: string; from?: number | undefined; to?: number | undefined })[],
): string | null {
  const s = { shots: resolveSegments(b.cut, b.scene.lengthFrames), fps: b.fps }
  const parts = clips.map((c) => {
    const { file, from = 0, to } = typeof c === 'string' ? { file: c } : c
    const stretch = madeOfStretch(madeFrom(root, file.replace(/^\.?\//, '')))
    if (stretch?.scene !== scene) return null
    return {
      file,
      start: stretch.from + Math.round(from * b.fps),
      end: to === undefined ? Math.min(stretch.to, b.scene.lengthFrames) : stretch.from + Math.round(to * b.fps),
    }
  })
  for (const [i, next] of parts.entries()) {
    const before = parts[i - 1]
    const shot = before && next ? joinedInside(s, before.end, next.start) : undefined
    if (shot)
      return `${before!.file} and ${next!.file} would be joined in the middle of shot ${shot}, where both show the same view: the picture jumps there. Join clips only where the final cut goes to another shot. Make shot ${shot} whole in one clip, or give the final cut a clearly different shot at that point.`
  }
  return null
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

// The names of the people standing in a scene's set; none when the scene has no set yet.
export function namesInSet(studio: Studio, root: string, sceneId: string): string[] {
  try {
    const b = studio.bundle(root, sceneId)
    return Object.keys(b.scene.entities).map((id) => b.names[id] ?? id)
  } catch {
    return []
  }
}

// These scenes with their places, as their sets are now; one without a set is left out.
export const placedIn = (studio: Studio, root: string, library: Library, ids: string[]): Placed[] =>
  library.scenes.flatMap((s) => {
    if (!ids.includes(s.id) || !s.set) return []
    try {
      return [{ id: s.id, title: s.title, place: s.set.name, stands: standsIn(studio.bundle(root, s.id)) }]
    } catch {
      return []
    }
  })

// Whether a scene has a set with cameras, which a picture of it can be held against.
export function hasCameras(studio: Studio, root: string, sceneId: string): boolean {
  try {
    return studio.bundle(root, sceneId).cameras.length > 0
  } catch {
    return false
  }
}

// Why nothing can be built on the plan of these scenes yet; null when somebody has judged it as it stands, which is done
// here when nobody has.
export async function planProblem(root: string, ids: string[], judge: Judge, signal: AbortSignal): Promise<string | null> {
  const { open } = await reviewPlan(root, planIn(loadRecords(root), ids), judge, [], signal, true)
  return open
    ? `The words of the plan leave open what this would be made from. Somebody who did not write it found:\n${open}\nThe plan is the director's to write: when you are not the director, pass this on word for word, with ask_director or in your report, and go on once it is settled.`
    : null
}

// Faults as the user reads them too. The question each was found with is the judge's, in English; what was found says
// itself where it is, in the user's language.
export const weighed = (points: string, text: Studio['text']): string =>
  points.replace(/^- \[(severe|major|minor)\].*\n +/gm, (_, w: string) => `- **${text(`review.weight.${w}`)}** `)

export const FILE_INPUTS = ['images', 'image', 'end_image', 'videos', 'video', 'audios', 'audio', 'max_images']

// Puts a file into the project with who made it. `from`: the files of the project it is made from; none for what ForeLens
// draws from the scene.
export type Keep = (file: string, bytes: Uint8Array, from?: string[]) => string
// `submit` generates at once.
export interface Submitting {
  submit(generation: GenerationRequest, signal: AbortSignal): Promise<string> | void
  // Whether the user has said something to the agent in this turn that it has not read yet.
  spokenTo?(): boolean
}
