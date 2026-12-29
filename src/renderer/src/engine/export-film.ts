import type { SceneBundle } from '../../../shared/scene-file.js'
import { resolveSegments } from '../../../shared/edit-version.js'
import { spokenSpans } from '../../../shared/loudness.js'
import { cutsAmong, secondBeside } from '../../../shared/uneven.js'
import { exportCodec, exportVideo } from './export-video.js'
import { joinVideos, measureFrames, type Beside, type Corner } from './join-videos.js'
import type { SoundBuffers } from './sound.js'

// A scene of the film: its finished video, or none when its preview stands in with the sounds of the timeline.
export type FilmPart = { video(): Promise<Uint8Array>; bundle: SceneBundle | null } | { video: null; bundle: SceneBundle; sounds(): Promise<SoundBuffers> }

// The preview of a scene, to play beside its finished video shot by shot.
async function besideOf(video: Uint8Array, bundle: SceneBundle, corner: Corner, onProgress: (done: number) => void): Promise<Beside> {
  const bytes = await exportVideo({ ...bundle, sounds: [] }, { kind: 'cut' }, {}, onProgress, 'preview')
  const { scene, cut, fps } = bundle
  const cuts = resolveSegments(cut, scene.lengthFrames)
    .slice(1)
    .map((s) => s.startFrame / fps)
  const measured = await measureFrames(video)
  const last = measured.at(-1)?.at ?? 0
  const film = { seconds: last + last / Math.max(1, measured.length), cuts: cutsAmong(measured, cuts.length) }
  const preview = { seconds: scene.lengthFrames / fps, cuts }
  return { bytes, corner, second: (at) => secondBeside(at, film, preview) }
}

// The whole film as one MP4 of the project's size, its scenes one after another and their voices equally loud. With
// `beside`, a finished video has its preview in that corner.
// ponytail: the clips and the film are held in memory, good for some tens of minutes; mediabunny can write to a file
// while it encodes (StreamTarget) once films are longer.
export async function exportFilm(
  parts: FilmPart[],
  frame: { width: number; height: number },
  onProgress: (done: number) => void,
  beside?: Corner,
): Promise<Uint8Array> {
  await exportCodec(frame)
  const length = ({ bundle }: FilmPart): number => (bundle ? bundle.scene.lengthFrames / bundle.fps : 0)
  const whole = parts.reduce((n, p) => n + length(p), 0)
  const work = whole + parts.reduce((n, p) => n + (p.video && !beside ? 0 : length(p)), 0)
  let done = 0
  const clips: Parameters<typeof joinVideos>[0] = []
  for (const part of parts) {
    const spoken = part.bundle ? spokenSpans(part.bundle.sounds, part.bundle.fps) : []
    const from = done
    const drawn = (p: number): void => onProgress((from + p * length(part)) / work)
    if (part.video) {
      const bytes = await part.video()
      clips.push({ bytes, spoken, beside: beside && part.bundle ? await besideOf(bytes, part.bundle, beside, drawn) : undefined })
      if (beside) done += length(part)
    } else {
      clips.push({
        bytes: await exportVideo(part.bundle, { kind: 'cut' }, await part.sounds(), drawn, 'preview'),
        spoken,
      })
      done += length(part)
    }
  }
  return joinVideos(clips, true, [], [], frame, (seconds) => onProgress(Math.min(1, (done + seconds) / work)))
}
