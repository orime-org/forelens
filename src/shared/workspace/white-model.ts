import { STORY_VIDEO } from '../film-models.js'
import type { Made } from './pictures.js'

// A white-model recording is named after the scene as it was when it was recorded, so that a later change to the scene
// leaves it behind: renders/<scene>/<cut or camera>-white[-from-to]-<mark>.mp4.
export const recordingFile = (scene: string, camera: string | undefined, kind: 'white' | 'depth', stretch: string, mark: string): string =>
  `renders/${scene}/${camera ?? 'cut'}-${kind}${stretch}-${mark}.mp4`

// How one scene stands: `mark` names it as it is now, `problems` counts what check_scene has open.
export interface StagedScene {
  id: string
  mark: string
  problems: number
  // How many of its changes could not happen as they are staged, as review_scene judged it; null when it has not been
  // judged as it is now.
  broken: number | null
  seconds: number
  // Some of its shots are drawn by code, so it is made shot by shot.
  mixed: boolean
  shots: { shotId: string; startFrame: number; endFrame: number }[]
  fps: number
}

// The most a story clip lasts, and the most its reference videos may last together.
const LONGEST = 30

const clean = (file: unknown): string => String(file).replace(/^\.?\//, '')
// The scenes a clip was made from the white model of.
const scenesOf = (made: Made): string[] =>
  /\.mp4$/i.test(made.file) ? (made.from ?? []).flatMap((f) => /^renders\/([^/]+)\/.*-white-.*\.mp4$/.exec(f)?.[1] ?? []) : []

// A shot is made in one piece: two clips of one view, however alike they are asked for, never meet, and the picture jumps.
// The shot a stretch of a scene breaks off in the middle of; undefined when it holds whole shots. Up to two seconds of the
// shot beside it are the room to choose the join in. A shot longer than a clip can be has to be broken.
export const brokenShot = (s: Pick<StagedScene, 'shots' | 'fps'>, from: number, to: number): string | undefined =>
  s.shots.find((x) => {
    const seen = Math.min(to, x.endFrame) - Math.max(from, x.startFrame)
    const length = x.endFrame - x.startFrame
    return seen > 2 * s.fps && seen < length && length <= LONGEST * s.fps
  })?.shotId

// The shot two parts laid one after the other meet in the middle of, by the frames of the scene the first ends at and
// the second begins at; undefined when they meet at a cut.
export const joinedInside = (s: Pick<StagedScene, 'shots' | 'fps'>, end: number, start: number): string | undefined => {
  const of = (frame: number): StagedScene['shots'][0] | undefined => s.shots.find((x) => frame >= x.startFrame && frame < x.endFrame)
  const [one, two] = [of(end - 1), of(start)]
  if (!one || one !== two || one.endFrame - one.startFrame > LONGEST * s.fps) return undefined
  // The clip of one side may run on over its cut, or begin before it, by as much as a clip's own cut is off.
  const near = s.fps / 2
  return end - one.startFrame <= near || one.endFrame - start <= near ? undefined : one.shotId
}

// Why the white model of these scenes cannot be shown or used yet: a clip copies it with its mistakes.
export function whiteModelNotRight(scenes: StagedScene[]): string | null {
  const bad = scenes.filter((s) => s.problems > 0)
  if (bad.length > 0)
    return `The white model is not right yet: check_scene has ${bad.map((s) => `${s.problems} open for ${s.id}`).join(', ')}. The clip copies the white model with its mistakes, so call check_scene, which names each, and mend them first; record it again when anything that is seen has changed.`
  const unjudged = scenes.filter((s) => s.broken === null)
  if (unjudged.length > 0)
    return `Nobody has judged yet whether ${unjudged.map((s) => s.id).join(', ')} could be filmed as it is now. Call review_scene, and mend what does not hold.`
  const broken = scenes.filter((s) => s.broken! > 0)
  if (broken.length > 0)
    return `Not everything in the white model could happen: review_scene found ${broken.map((s) => `${s.broken} changes in ${s.id}`).join(', ')} that do not hold. Mend them and call it again.`
  return null
}

// Why a clip of these scenes cannot be made yet; null when every step before it is done. The order is the order of the
// work: a sound set and performance, its recording, a clip that is given it.
// `made`: the files of the project, those still being generated with them; `held`: the clips that were held against their
// white model in every shot; `again`: what was wrong with the clip before.
export function whiteModelProblem(
  scenes: StagedScene[],
  input: Record<string, unknown>,
  model: string,
  made: Made[],
  held: string[],
  again?: string,
): string | null {
  const wrong = whiteModelNotRight(scenes)
  if (wrong) return wrong
  const whole = (s: StagedScene): string => recordingFile(s.id, undefined, 'white', '', s.mark)
  if (model !== STORY_VIDEO)
    return `This clip shows the film's story, so it is made with ${STORY_VIDEO}, the one model that is given the white-model video together with the pictures and voices. ${model} would never see the white model: camera, paths, turns and timing would be its own.`
  const videos = Array.isArray(input['videos']) ? input['videos'].map(clean) : []
  const given = (s: StagedScene): string[] => videos.filter((f) => madeOfStretch([f])?.scene === s.id && f.endsWith(`-${s.mark}.mp4`))
  const without = scenes.filter((s) => given(s).length === 0)
  if (without.length > 0)
    return `Put the white-model video into \`videos\` and say in the prompt what to take from it; missing: ${without.map(whole).join(', ')}, or a stretch of it. record_video (kind white, no camera, no stretch) records it from the scene as it is now; watch it person by person and shot by shot before you give it: sizes beside each other, where everyone walks and which way they face and turn, what hands and things do, what each camera sees.`
  const clips = made.map((m) => ({ file: m.file, scenes: scenesOf(m) })).filter((c) => c.scenes.length > 0)
  const before = scenes.filter((s) => clips.some((c) => c.scenes.includes(s.id)))
  const cut = scenes.filter((s) => !before.includes(s) && !s.mixed && s.seconds <= LONGEST && !given(s).includes(whole(s)))
  if (cut.length > 0)
    return `Make ${cut.map((s) => s.id).join(', ')} whole, in one clip along the final cut (${cut.map(whole).join(', ')}): it is short enough, and people, light and movement hold together only inside one clip. A single shot is made by itself afterwards, when it is the one thing wrong.`
  for (const s of scenes)
    for (const f of given(s)) {
      const { from, to } = madeOfStretch([f])!
      const shot = brokenShot(s, from, to)
      if (shot)
        return `${f} holds only a part of shot ${shot}. A shot is made in one piece: two clips of the same view never meet, and the picture jumps where they are joined. Record the whole shot (record_video, from the cut it begins at to the cut it ends at), or give the final cut a clearly different shot at that point.`
    }
  const elsewhere = clips.filter((c) => !c.scenes.some((id) => scenes.some((s) => s.id === id)))
  if (elsewhere.length > 0 && !clips.some((c) => held.includes(c.file)))
    return `One scene first: ${elsewhere[0]!.scenes.join(', ')} has been generated and nobody has held it against its white model yet. What is wrong there would be wrong in every scene. When it is there, hold every shot of it (photograph_shot with \`over\` and \`at\`), mend what the check shows, and then go on with the others.`
  if (before.length > 0 && !again?.trim())
    return `${before.map((s) => s.id).join(', ')} has been generated before. Say in \`again\` what is wrong with that clip, which step it comes from (the white model, a picture, a voice, the words) and what you changed there. The same input again is only another throw of the dice, paid for by the user.`
  return null
}

// The frames of its scene a clip was made of, read from the recording it was made from; null for a clip made without one.
// Words may stand between the frames and the mark: a short stretch whose last picture is held says so there.
export function madeOfStretch(from: string[]): { scene: string; from: number; to: number } | null {
  for (const file of from) {
    const found = /^renders\/([^/]+)\/[^/]*-white(?:-(\d+)-(\d+))?(?:-[a-z]+)*-[^/-]+\.mp4$/.exec(file)
    if (found) return { scene: found[1]!, from: Number(found[2] ?? 0), to: Number(found[3] ?? Infinity) }
  }
  return null
}

// The clips of the same scene that a clip of this stretch is cut to, before it and after it: of each side the last one
// made that shows the frame next to it. `at`: that frame, counted from where the clip begins. `frames`: how long the scene
// is; nothing of it comes after its end, though a clip of all of it is noted without one.
export function clipsBeside(
  stretch: { scene: string; from: number; to: number },
  made: Made[],
  but: string[] = [],
  frames = Infinity,
): { file: string; side: 'before' | 'after'; at: number }[] {
  const others = made.flatMap((m) => {
    const of = /\.mp4$/i.test(m.file) && !but.includes(m.file) ? madeOfStretch(m.from ?? []) : null
    return of?.scene === stretch.scene ? [{ file: m.file, ...of }] : []
  })
  return (
    [
      ['before', stretch.from - 1],
      ['after', stretch.to],
    ] as const
  ).flatMap(([side, frame]) => {
    const next = frame >= frames ? undefined : others.findLast((o) => frame >= o.from && frame < o.to)
    return next ? [{ file: next.file, side, at: frame - next.from }] : []
  })
}

// The shots of a clip that no picture of it was held against the white model in. `at`: the seconds of the clip that
// were held.
export function shotsNotHeld(
  shots: { shotId: string; startFrame: number; endFrame: number }[],
  stretch: { from: number; to: number },
  at: number[],
  fps: number,
): string[] {
  const held = at.map((s) => stretch.from + Math.floor(s * fps + 1e-6))
  return shots
    .filter((s) => s.startFrame < stretch.to && s.endFrame > stretch.from && !held.some((f) => f >= s.startFrame && f < s.endFrame))
    .map((s) => s.shotId)
}

// Pictures taken out of a white-model video: whatever is painted from one keeps some of its colours.
export const whiteFramesIn = (made: Made[], files: string[]): string[] =>
  files.filter((f) => made.some((m) => m.file === f && m.from?.some((from) => /(^|\/)[^/]*white-[^/]*\.mp4$/.test(from))))
