import type { SceneBundle } from '../../../shared/scene-file.js'
import { resolveSegments } from '../../../shared/edit-version.js'
import { spokenSpans, type Span } from '../../../shared/loudness.js'
import { cutsAmong, secondBeside } from '../../../shared/uneven.js'
import { exportCodec, exportVideo } from './export-video.js'
import { plannedSpans, srtOf, type Cue, type Languages } from '../../../shared/subtitles.js'
import { filmSound, joinVideos, measureFrames, secondsOf, withPreview, type Beside, type Place } from './join-videos.js'
import { durationsOf, type SoundBuffers } from './sound.js'

// A scene of the film: its finished video, or none when its preview stands in with the sounds of the timeline.
// `cues`: its subtitles, given when each of its lines is said.
export type FilmPart = { cues(said: Record<string, Span>): Cue[] } & (
  | { video(): Promise<Uint8Array>; bundle: SceneBundle | null }
  | { video: null; bundle: SceneBundle; sounds(): Promise<SoundBuffers> }
)

// How a film is exported: with its preview somewhere or by itself, and its subtitles drawn into the picture, in a file
// beside it, or left out.
export interface FilmOptions {
  place?: Place | undefined
  subtitles?: 'picture' | 'file' | undefined
  languages: Languages
}

// The preview of a scene, to play beside its finished video shot by shot.
async function besideOf(video: Uint8Array, bundle: SceneBundle, onProgress: (done: number) => void): Promise<Beside> {
  const bytes = await exportVideo({ ...bundle, sounds: [] }, { kind: 'cut' }, {}, onProgress, 'preview')
  const { scene, cut, fps } = bundle
  const cuts = resolveSegments(cut, scene.lengthFrames)
    .slice(1)
    .map((s) => s.startFrame / fps)
  const measured = await measureFrames(video)
  const last = measured.at(-1)?.at ?? 0
  const film = { seconds: last + last / Math.max(1, measured.length), cuts: cutsAmong(measured, cuts.length) }
  const preview = { seconds: scene.lengthFrames / fps, cuts }
  return { bytes, second: (at) => secondBeside(at, film, preview) }
}

// The whole film as one MP4 of the project's size, its scenes one after another and their voices equally loud, and its
// subtitles when they are to be a file.
// ponytail: the clips and the film are held in memory, good for some tens of minutes; mediabunny can write to a file
// while it encodes (StreamTarget) once films are longer.
export async function exportFilm(
  parts: FilmPart[],
  frame: { width: number; height: number },
  onProgress: (done: number) => void,
  { place, subtitles, languages }: FilmOptions,
): Promise<{ film: Uint8Array; srt: string | null }> {
  await exportCodec(place === 'under' ? withPreview(frame) : frame)
  const length = ({ bundle }: FilmPart): number => (bundle ? bundle.scene.lengthFrames / bundle.fps : 0)
  const whole = parts.reduce((n, p) => n + length(p), 0)
  const work = whole + parts.reduce((n, p) => n + (p.video && !place ? 0 : length(p)), 0)
  let done = 0
  const clips: Parameters<typeof joinVideos>[0] = []
  const cues: Cue[] = []
  let begins = 0
  for (const part of parts) {
    const spoken = part.bundle ? spokenSpans(part.bundle.sounds, part.bundle.fps) : []
    const from = done
    const drawn = (p: number): void => onProgress((from + p * length(part)) / work)
    if (part.video) {
      const bytes = await part.video()
      clips.push({
        bytes,
        spoken,
        beside: place && part.bundle ? await besideOf(bytes, part.bundle, drawn) : undefined,
        cues: subtitles && part.bundle ? part.cues((await filmSound(bytes, part.bundle.sounds, part.bundle.fps)).said) : [],
      })
      if (place) done += length(part)
    } else {
      const { bundle } = part
      const sounds = await part.sounds()
      clips.push({
        bytes: await exportVideo(bundle, { kind: 'cut' }, sounds, drawn, 'preview'),
        spoken,
        cues: subtitles ? part.cues(plannedSpans(bundle.sounds, bundle.fps, durationsOf(sounds))) : [],
      })
      done += length(part)
    }
    const { bytes, cues: own = [] } = clips.at(-1)!
    cues.push(...own.map((c) => ({ ...c, from: c.from + begins, to: c.to + begins })))
    begins += await secondsOf(bytes)
  }
  const film = await joinVideos(clips, true, [], [], frame, (seconds) => onProgress(Math.min(1, (done + seconds) / work)), {
    place,
    subtitles: subtitles === 'picture' ? languages : undefined,
  })
  return { film, srt: subtitles === 'file' ? srtOf(cues, languages) : null }
}
