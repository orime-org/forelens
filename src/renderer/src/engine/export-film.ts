import type { SceneBundle } from '../../../shared/scene-file.js'
import { spokenSpans } from '../../../shared/loudness.js'
import { exportCodec, exportVideo } from './export-video.js'
import { joinVideos } from './join-videos.js'
import type { SoundBuffers } from './sound.js'

// A scene of the film: its finished video, or none when its preview stands in with the sounds of the timeline.
export type FilmPart = { video(): Promise<Uint8Array>; bundle: SceneBundle | null } | { video: null; bundle: SceneBundle; sounds(): Promise<SoundBuffers> }

// The whole film as one MP4 of the project's size, its scenes one after another and their voices equally loud.
// ponytail: the clips and the film are held in memory, good for some tens of minutes; mediabunny can write to a file
// while it encodes (StreamTarget) once films are longer.
export async function exportFilm(parts: FilmPart[], frame: { width: number; height: number }, onProgress: (done: number) => void): Promise<Uint8Array> {
  await exportCodec(frame)
  const length = ({ bundle }: FilmPart): number => (bundle ? bundle.scene.lengthFrames / bundle.fps : 0)
  const whole = parts.reduce((n, p) => n + length(p), 0)
  const work = whole + parts.reduce((n, p) => n + (p.video ? 0 : length(p)), 0)
  let done = 0
  const clips: Parameters<typeof joinVideos>[0] = []
  for (const part of parts) {
    const spoken = part.bundle ? spokenSpans(part.bundle.sounds, part.bundle.fps) : []
    if (part.video) clips.push({ bytes: await part.video(), spoken })
    else {
      const from = done
      clips.push({
        bytes: await exportVideo(part.bundle, { kind: 'cut' }, await part.sounds(), (p) => onProgress((from + p * length(part)) / work), 'preview'),
        spoken,
      })
      done += length(part)
    }
  }
  return joinVideos(clips, true, [], [], frame, (seconds) => onProgress(Math.min(1, (done + seconds) / work)))
}
