import { STORY_VIDEO } from '../film-models.js'
import type { Made } from './pictures.js'

// A white-model recording is named after the scene as it was when it was recorded, so that a later change to the scene
// leaves it, and the user's agreement to it, behind: renders/<scene>/<cut or camera>-white[-from-to]-<mark>.mp4.
export const recordingFile = (scene: string, camera: string | undefined, kind: 'white' | 'depth', stretch: string, mark: string): string => `renders/${scene}/${camera ?? 'cut'}-${kind}${stretch}-${mark}.mp4`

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
}

// The most a story clip lasts, and the most its reference videos may last together.
const LONGEST = 30

const clean = (file: unknown): string => String(file).replace(/^\.?\//, '')
// The scenes a clip was made from the white model of.
const scenesOf = (made: Made): string[] => (/\.mp4$/i.test(made.file) ? (made.from ?? []).flatMap((f) => /^renders\/([^/]+)\/.*-white-.*\.mp4$/.exec(f)?.[1] ?? []) : [])

// Why the white model of these scenes cannot be shown or used yet: a clip copies it with its mistakes.
export function whiteModelNotRight(scenes: StagedScene[]): string | null {
  const bad = scenes.filter((s) => s.problems > 0)
  if (bad.length > 0) return `The white model is not right yet: check_scene has ${bad.map((s) => `${s.problems} open for ${s.id}`).join(', ')}. The clip copies the white model with its mistakes, so mend the set and the performance first, then record it and put it before the user.`
  const unjudged = scenes.filter((s) => s.broken === null)
  if (unjudged.length > 0) return `Nobody has judged yet whether ${unjudged.map((s) => s.id).join(', ')} could be filmed as it is now. Call review_scene, and mend what does not hold.`
  const broken = scenes.filter((s) => s.broken! > 0)
  if (broken.length > 0) return `Not everything in the white model could happen: review_scene found ${broken.map((s) => `${s.broken} changes in ${s.id}`).join(', ')} that do not hold. Mend them and call it again.`
  return null
}

// Why a clip of these scenes cannot be made yet; null when every step before it is done. The order is the order of the
// work: a sound set and performance, the white model the user agreed to, a clip that is given it.
// `made`: the files of the project, those still being generated with them; `agreed`: the files the user agreed to on a
// card; `again`: what was wrong with the clip before.
export function whiteModelProblem(scenes: StagedScene[], input: Record<string, unknown>, model: string, made: Made[], agreed: string[], again?: string): string | null {
  const wrong = whiteModelNotRight(scenes)
  if (wrong) return wrong
  const whole = (s: StagedScene): string => recordingFile(s.id, undefined, 'white', '', s.mark)
  const open = scenes.filter((s) => !agreed.includes(whole(s)))
  if (open.length > 0)
    return `The user has not agreed to the white model of ${open.map((s) => s.id).join(', ')} as it is now. Record the whole final cut with record_video (kind white, no camera, no stretch): ${open.map(whole).join(', ')}. Watch it yourself, person by person and shot by shot: sizes beside each other, where everyone walks and which way they face and turn, what hands and things do, what each camera sees. When it is right, hand it back with this path, for the director to put before the user as a row of the task table that is awaiting_user, with the file in \`files\`. Only the user's button on that card counts, and a change to the scene after it asks for it again.`
  if (model !== STORY_VIDEO) return `This clip shows the film's story, so it is made with ${STORY_VIDEO}, the one model that is given the white-model video together with the pictures and voices. ${model} would never see the white model: camera, paths, turns and timing would be its own.`
  const videos = Array.isArray(input['videos']) ? input['videos'].map(clean) : []
  const given = (s: StagedScene): string[] => videos.filter((f) => f.startsWith(`renders/${s.id}/`) && f.includes('-white-') && f.endsWith(`-${s.mark}.mp4`))
  const without = scenes.filter((s) => given(s).length === 0)
  if (without.length > 0) return `Put the white-model video into \`videos\` and say in the prompt what to take from it; missing: ${without.map(whole).join(', ')}, or a stretch of it recorded from the scene as it is now.`
  const clips = made.map((m) => ({ file: m.file, scenes: scenesOf(m) })).filter((c) => c.scenes.length > 0)
  const before = scenes.filter((s) => clips.some((c) => c.scenes.includes(s.id)))
  const cut = scenes.filter((s) => !before.includes(s) && !s.mixed && s.seconds <= LONGEST && !given(s).includes(whole(s)))
  if (cut.length > 0) return `Make ${cut.map((s) => s.id).join(', ')} whole, in one clip along the final cut (${cut.map(whole).join(', ')}): it is short enough, and people, light and movement hold together only inside one clip. A single shot is made by itself afterwards, when it is the one thing wrong.`
  const elsewhere = clips.filter((c) => !c.scenes.some((id) => scenes.some((s) => s.id === id)))
  const passed = agreed.some((f) => /^(generated\/|renders\/[^/]+\/real-).*\.mp4$/i.test(f))
  if (elsewhere.length > 0 && !passed) return `One scene first: ${elsewhere[0]!.scenes.join(', ')} has been generated and the user has not agreed to it yet. What is wrong there would be wrong in every scene. Hold it against its white model, have the director put it before the user as a row that is awaiting_user with the clip in \`files\`, and go on with the others once they agree.`
  if (before.length > 0 && !again?.trim()) return `${before.map((s) => s.id).join(', ')} has been generated before. Say in \`again\` what is wrong with that clip, which step it comes from (the white model, a picture, a voice, the words) and what you changed there. The same input again is only another throw of the dice, paid for by the user.`
  return null
}

// The frames of its scene a clip was made of, read from the recording it was made from; null for a clip made without one.
export function madeOfStretch(from: string[]): { scene: string; from: number; to: number } | null {
  for (const file of from) {
    const found = /^renders\/([^/]+)\/[^/]*-white(?:-(\d+)-(\d+))?-[^/-]+\.mp4$/.exec(file)
    if (found) return { scene: found[1]!, from: Number(found[2] ?? 0), to: Number(found[3] ?? Infinity) }
  }
  return null
}

// The shots of a clip that no picture of it was held against the white model in. `at`: the seconds of the clip that
// were held.
export function shotsNotHeld(shots: { shotId: string; startFrame: number; endFrame: number }[], stretch: { from: number; to: number }, at: number[], fps: number): string[] {
  const held = at.map((s) => stretch.from + Math.floor(s * fps + 1e-6))
  return shots.filter((s) => s.startFrame < stretch.to && s.endFrame > stretch.from && !held.some((f) => f >= s.startFrame && f < s.endFrame)).map((s) => s.shotId)
}
