import { existsSync, readFileSync, statSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { resolveSegments } from '../shared/edit-version.js'
import { mediaOf, titleOf } from '../shared/made-files.js'
import { decodeWav } from '../shared/sound.js'
import { FINAL_OF, SAMPLE_DAYS, STORY_VIDEO } from '../shared/film-models.js'
import { fileOf, readLibrary, subjectOf } from '../shared/workspace/pictures.js'
import { roleOf } from '../shared/workspace/roots.js'
import { clipsBeside, madeOfStretch } from '../shared/workspace/white-model.js'
import { madeFiles, madeFrom, sampleOf } from './made-by.js'
import { fileSeconds, hear } from './gateway.js'
import { filmFiles, scenesBeside } from './film-library.js'
import { loadRecords } from './chat-log.js'
import type { Studio } from './studio.js'
import { countShots, shotLists } from './counting.js'
import { whoIsWhichColor } from './scene-words.js'

// The reference files of a video, by the list they are given in, and how a prompt names each of them.
const REFERENCES = ['images', 'videos', 'audios'] as const
export const referenceFiles = (input: Record<string, unknown>): { mark: string; list: (typeof REFERENCES)[number]; n: number; file: string }[] =>
  REFERENCES.flatMap((list) =>
    (Array.isArray(input[list]) ? (input[list] as unknown[]) : []).map((file, i) => ({ mark: `{{ref:${list}:${i + 1}}}`, list, n: i + 1, file: String(file) })),
  )

// Reference files the prompt says nothing about: the model would have to guess who or what they show.
export const unnamedReferences = (input: Record<string, unknown>): string[] =>
  (input['prompt'] ? referenceFiles(input) : []).filter((r) => !String(input['prompt']).includes(r.mark)).map((r) => `${r.mark} (${r.file})`)

// How long the words of a clip are, in Chinese characters, or two words of a language that is written with spaces for
// one; lines that are spoken and the names of files do not count. The guide of the model has it at most 500
// (https://docs.byteplus.com/docs/en/modelark/create-video-generation-task-api.md): with the same white model and
// pictures, two scenes of six seconds came back with bodies nobody has and with cuts of the model's own from 1,500, and
// as the white model has them from 480.
// ponytail: the 50 for each second past ten are a guess, to be measured on a long scene.
export function roomFor(prompt: string, seconds: number): { is: number; most: number } {
  const told = prompt.replace(/\{\{[^}]*\}\}/g, ' ').replace(/"[^"]*"|“[^”]*”|「[^」]*」/g, ' ')
  const signs = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu
  const words = told.replace(signs, ' ').match(/[\p{L}\p{N}]+/gu) ?? []
  return { is: Math.round((told.match(signs) ?? []).length + words.length / 2), most: Math.max(500, Math.round(seconds) * 50) }
}

// Words of a prompt that mean nothing to a model that sees only this one prompt: another scene or clip it was never
// shown, and codes and camera figures, which come out painted on a wall. What stands in quotes is spoken or is meant to
// be read, so it is left alone.
const NEVER_SHOWN = [
  /#[0-9a-f]{6}\b/gi,
  /\b\d{4,5}\s?(?:K|Kelvin)\b/g,
  /\bf\/\d+(?:\.\d+)?/gi,
  /\bISO\s?\d{2,5}\b/g,
  /(?:上一|前一|下一)(?:场(?!雨|雪)|段视频|条视频)|第\s?[\d一二三四五六七八九十]+\s?场(?!雨|雪|比赛|球)|同上/g,
  /\b(?:previous|last|next|earlier) (?:scene|clip|video)s?\b|\bscene \d+\b|\bas (?:in|with) the (?:scene|clip) before\b/gi,
]
export const neverShown = (prompt: string): string[] => {
  const told = prompt.replace(/\{\{[^}]*\}\}/g, ' ').replace(/"[^"]*"|“[^”]*”|「[^」]*」/g, ' ')
  return [...new Set(NEVER_SHOWN.flatMap((words) => told.match(words) ?? []))]
}

// The input of a clip's full size, with what the gateway reckons its price by; throws when the clip cannot be brought to it.
export function finalInput(root: string, model: string, input: Record<string, unknown>, wanted: string | undefined): Record<string, unknown> {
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
    ...(model === FINAL_OF[STORY_VIDEO] ? { video_seconds: Math.ceil(read - 0.05) } : {}),
  }
}

// What the video models take: https://docs.byteplus.com/docs/en/modelark/create-video-generation-task-api.md
export function shapeProblem(pictures: { file: string; width: number; height: number }[]): string | null {
  const wrong = pictures.filter(({ width: w, height: h }) => Math.min(w, h) < 300 || Math.max(w, h) > 6000 || w / h < 0.4 || w / h > 2.5)
  if (wrong.length === 0) return null
  return `The video model turns these pictures down: ${wrong.map((p) => `${p.file} (${p.width}x${p.height})`).join(', ')}. Each side has to be 300 to 6000 pixels long, and the width 0.4 to 2.5 times the height. Cut it wider out of the picture it came from, or enlarge it evenly.`
}

export async function pictureSizes(root: string, input: Record<string, unknown>): Promise<{ file: string; width: number; height: number }[]> {
  const files = ['image', 'end_image', 'images'].flatMap((name) => input[name]).filter((f): f is string => typeof f === 'string' && !/^[a-z]+:/i.test(f))
  if (files.length === 0) return []
  const { nativeImage } = await import('electron')
  // One it cannot read has no size here, and is left to the model.
  return files.flatMap((file) => {
    const image = nativeImage.createFromPath(resolve(root, file))
    return image.isEmpty() ? [] : [{ file, ...image.getSize() }]
  })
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
export const spread = (all: number[], most: number): number[] =>
  all.length <= most ? all : Array.from({ length: most }, (_, i) => all[Math.round((i * (all.length - 1)) / (most - 1))]!)
export const edges = (segments: { startFrame: number; endFrame: number }[]): number[] =>
  segments.flatMap((x) => [x.startFrame, Math.floor((x.startFrame + x.endFrame) / 2), x.endFrame - 1])

// The files a generation is given, said in words, and pictures of what they hold for somebody who cannot watch a video.
export async function givenFiles(
  root: string,
  studio: Studio,
  keep: (file: string, bytes: Uint8Array) => string,
  given: { mark: string; file: string }[],
): Promise<{ files: string[]; pictures: string[]; counted: boolean }> {
  const { assets } = readLibrary(loadRecords(root))
  const files: string[] = []
  const pictures: string[] = []
  let counted = false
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
      const shots = await countShots(studio, root, white.scene, b)
      const lists = shots ? shotLists(shots, b.fps, white.from, white.to) : []
      if (lists.length > 0) counted = true
      files.push(
        `${mark} ${file}: the white-model video of the scene. In it: ${whoIsWhichColor(b)}${lists.length > 0 ? `\n  What each shot of it shows of the film's list of things, and how many:\n${lists.map((x) => `  - ${x}`).join('\n')}` : ''}`,
      )
    } else
      files.push(
        `${mark} ${file}${who ? `: ${mediaOf(file) === 'audio' ? 'the voice' : 'a picture'} of ${who}; here it is ${roleOf(readLibrary(loadRecords(root)), file)}` : ''}`,
      )
  }
  return { files, pictures, counted }
}

// What is heard in a file, or in some seconds of it; null when there is no sound in it.
export async function heardIn(
  root: string,
  studio: Studio,
  file: string,
  by: { key: string; agentId: string },
  part: { from: number; to: number | null } = { from: 0, to: null },
): Promise<string | null> {
  const whole = part.from === 0 && part.to === null
  const own = whole && mediaOf(file) === 'audio' && /\.(wav|mp3)$/i.exec(file)?.[1]?.toLowerCase()
  const bytes = own ? readFileSync(join(root, file)) : await studio.window({ kind: 'takeSound', root, file, ...part }).catch(() => null)
  if (!bytes) return null
  const heard = await hear(
    root,
    by.key,
    { bytes, format: own === 'mp3' ? 'mp3' : 'wav' },
    { agentId: by.agentId, title: studio.text('gen.heard', { file: titleOf(file) }) },
  )
  // A sound file of the user's may be written another way than the sound taken out of a clip.
  let levels = ''
  try {
    if (own !== 'mp3') levels = `\n\n${levelsIn(bytes)}`
  } catch {
    // heard all the same
  }
  return heard + levels
}

// Nothing at all is heard below this, in dBFS, not even a room, and a gap this many seconds long is noticed.
const NOTHING = -70
const GAP = 0.1
// How loud it is at every half second, for whoever cannot listen: the one who does calls a rustle loud. Beside it where
// nothing is heard at all: the loudest of a half second hides that a clock ticks out of a void.
export function levelsIn(wav: Uint8Array): string {
  const { sampleRate, channel } = decodeWav(wav)
  const every = (seconds: number): number[] => {
    const size = Math.floor(sampleRate * seconds)
    return Array.from({ length: Math.floor(channel.length / size) }, (_, n) => {
      const energy = channel.subarray(n * size, (n + 1) * size).reduce((sum, x) => sum + x * x, 0) / size
      return Math.max(-90, 10 * Math.log10(energy + 1e-12))
    })
  }
  const levels = every(0.1)
  const gaps: string[] = []
  const fine = [...every(0.02).map((l) => l < NOTHING), false]
  for (let i = 0, from = 0; i < fine.length; i++) {
    if (fine[i]) continue
    if ((i - from) * 0.02 >= GAP - 1e-9) gaps.push(`${(from * 0.02).toFixed(2)}-${(i * 0.02).toFixed(2)}`)
    from = i + 1
  }
  const halves = Array.from({ length: Math.ceil(levels.length / 5) }, (_, n) => `${n / 2} s ${Math.round(Math.max(...levels.slice(n * 5, n * 5 + 5)))}`)
  return `Measured by the program, the loudest tenth of each half second in dBFS (somebody speaking stands at about -25; what is under -38 is a soft rustle or the room, whatever it was called above): ${halves.join(', ')}.${
    gaps.length > 0
      ? ` Nothing at all is heard, no room either, at ${gaps.slice(0, 40).join(', ')} s${gaps.length > 40 ? ` and at ${gaps.length - 40} more places` : ''}: between the lines of a voice by itself that is right; in a scene it sounds like a fault, and whatever the listener wrote down for these seconds is not there.`
      : ''
  }`
}

// Sheets of a clip's pictures at these seconds.
export const clipSheets = (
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

// Pictures of what a clip made from these files is cut to, each with what it is: the clips of its own scene beside it, and
// where it begins or ends the scene, the end of the scene before and the start of the one after, whoever filmed those.
export async function besideIt(
  root: string,
  studio: Studio,
  keep: (file: string, bytes: Uint8Array) => string,
  from: string[],
  but: string[] = [],
): Promise<string[]> {
  const stretch = madeOfStretch(from.map((f) => f.replace(/^\.?\//, '')))
  if (!stretch) return []
  const { fps, cut, scene } = studio.bundle(root, stretch.scene)
  const pictures: string[] = []
  const frames = resolveSegments(cut, scene.lengthFrames).at(-1)?.endFrame ?? 0
  const beside: { file: string; side: 'before' | 'after'; at: number; of?: string }[] = [
    ...clipsBeside(stretch, madeFiles(root), but, frames),
    ...scenesBeside(filmFiles(loadRecords(root)), stretch, frames),
  ]
  for (const { file, side, at: frame, of } of beside) {
    if (!existsSync(join(root, file))) continue
    const last = fileSeconds(root, file) - 1 / fps
    const at = frame === Infinity ? Math.floor(last * fps) : frame
    // From the cut away, a second apart: something may be hidden or turned from the camera right at it.
    const moments = [0, 1, 2]
      .map((s) => at / fps + (side === 'before' ? -s : s))
      .filter((t) => t >= 0 && t <= last)
      .map((t) => Math.round(t * 100) / 100)
      .sort((x, y) => x - y)
    const taken = await clipSheets(root, studio, keep, `renders/looked/${basename(file).replace(/\.\w+$/, '')}-${side}`, file, moments)
    pictures.push(
      ...taken.map((p) =>
        of === undefined
          ? `${p}: not this clip but the one of the same scene it is cut to, right ${side} it`
          : `${p}: not this clip but the scene right ${side} it in the film, "${of}", where the two meet; hours or another place may lie between them, and what the plan does not say has changed in between is the same`,
      ),
    )
  }
  return pictures
}
