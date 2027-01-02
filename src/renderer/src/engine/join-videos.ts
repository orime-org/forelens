import {
  ALL_FORMATS,
  BufferSource,
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  MP4,
  Mp4OutputFormat,
  Output,
  VideoSampleSink,
  type InputVideoTrack,
  type VideoSample,
} from 'mediabunny'
import { encodeWav } from '../../../shared/sound.js'
import { duckOf, levelOf, levelsAmong, ratio, spokenSpans, type Span } from '../../../shared/loudness.js'
import { plannedSpans, saidIn, spokenLines, type Cue, type Languages } from '../../../shared/subtitles.js'
import type { Sound } from '../../../shared/sound.js'
import type { Measured } from '../../../shared/uneven.js'
import type { Beat } from '../../../shared/beat.js'
import { GREY, stepBetween, type Step } from '../../../shared/camera-moves.js'
import { BEAT_RATE, beatIn } from './beat.js'
import { channelsOf, encodeCanvas, soundOf, soundTogether } from './encode-pictures.js'
import { drawSubtitles, loadSubtitleFont } from './subtitles.js'

const ownLevel =
  (spoken: Span[]) =>
  ({ sound, at, from, to }: { sound: AudioBuffer | null; at: number; from: number; to: number }): number | null =>
    sound &&
    levelOf(
      channelsOf(sound).map((c) => c.subarray(from * sound.sampleRate, to * sound.sampleRate)),
      sound.sampleRate,
      spoken.map((s) => ({ from: s.from - at, to: s.to - at })),
    )

// What is heard in the finished film of a scene: by how many decibels it has to be moved for its voices to stand where
// those of all films do, null when it has none, and when each line is said.
export async function filmSound(bytes: Uint8Array, sounds: Sound[], fps: number): Promise<{ level: number | null; said: Record<string, Span> }> {
  const spoken = spokenSpans(sounds, fps)
  const planned = plannedSpans(sounds, fps)
  const sound = spoken.length > 0 ? await soundOf(bytes) : null
  if (!sound) return { level: null, said: planned }
  return {
    level: ownLevel(spoken)({ sound, at: 0, from: 0, to: sound.duration }),
    said: spokenLines(sounds).length > 0 ? saidIn(channelsOf(sound), sound.sampleRate, planned) : planned,
  }
}

// Where the preview of a finished video plays: whole and as large below it, beside it when the film is upright, or small in the top corner that has nothing
// in it that matters, which differs from scene to scene.
export type Place = 'under' | 'right' | 'left'
// A video that plays with a clip; `second` says which of its seconds belongs to one of the clip.
export interface Beside {
  bytes: Uint8Array
  second(at: number): number
}
// How wide it is of the picture and how far from its edges: small enough to stay clear of a head in the middle.
const BESIDE = { width: 0.233, gap: 0.0125 }

// The picture of a video at a second, asked for in the order they are played.
async function follow(bytes: Uint8Array): Promise<{ at(second: number): Promise<VideoSample>; end(): Promise<void> }> {
  const track = await new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) }).getPrimaryVideoTrack()
  const pictures = track && new VideoSampleSink(track).samples()
  const first = await pictures?.next()
  if (!pictures || !first || first.done) throw new Error('the preview has no picture in it')
  let now = first.value
  let next = await pictures.next()
  return {
    at: async (second) => {
      while (!next.done && next.value.timestamp <= second + 1e-3) {
        now.close()
        now = next.value
        next = await pictures.next()
      }
      return now
    },
    end: async () => {
      now.close()
      if (!next.done) next.value.close()
      await pictures.return()
    },
  }
}

// The size of a film with its whole preview, and where in it the preview begins.
const upright = (film: { width: number; height: number }): boolean => film.height > film.width
export const withPreview = (film: { width: number; height: number }): { width: number; height: number } =>
  upright(film) ? { width: film.width * 2, height: film.height } : { width: film.width, height: film.height * 2 }
const previewAt = (film: { width: number; height: number }): [x: number, y: number] => (upright(film) ? [film.width, 0] : [0, film.height])
function drawBeside(
  context: OffscreenCanvasRenderingContext2D,
  { width, height }: { width: number; height: number },
  picture: VideoSample,
  place: Place,
): void {
  if (place === 'under') return picture.draw(context, ...previewAt({ width, height }), width, height)
  const [w, gap, edge] = [BESIDE.width * width, BESIDE.gap * width, width / 480]
  const h = (w * height) / width
  const x = place === 'left' ? gap : width - gap - w
  context.save()
  context.beginPath()
  context.roundRect(x - edge, gap - edge, w + 2 * edge, h + 2 * edge, 3.5 * edge)
  context.fillStyle = '#fff'
  context.fill()
  context.beginPath()
  context.roundRect(x, gap, w, h, 2.5 * edge)
  context.clip()
  picture.draw(context, x, gap, w, h)
  context.restore()
}

export const secondsOf = (bytes: Uint8Array): Promise<number> => new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) }).computeDuration()

// A file that is what joining gives, as it is: drawn again it would only lose, and playing and exporting the film make its
// scenes equally loud by themselves. One that does not say how its colours are meant gets that written into it, as they are
// read here, its pictures untouched: other programs guess for themselves, and one scene looks lighter than the next. Null for
// any other file.
async function asJoined(bytes: Uint8Array): Promise<Uint8Array | null> {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) })
  const [format, video, audio] = [await input.getFormat(), await input.getPrimaryVideoTrack(), await input.getPrimaryAudioTrack()]
  if (format !== MP4 || video?.codec !== 'avc' || (audio && audio.codec !== 'aac')) return null
  if ((await video.getColorSpace()).matrix) return bytes
  const [read, pictures, sound] = [
    await new VideoSampleSink(video).getSample(await video.getFirstTimestamp()),
    await video.getDecoderConfig(),
    await audio?.getDecoderConfig(),
  ]
  if (!read || !pictures) return null
  const decoderConfig = { ...pictures, colorSpace: read.colorSpace.toJSON() }
  read.close()
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() })
  const [seen, heard] = [new EncodedVideoPacketSource('avc'), audio && sound ? new EncodedAudioPacketSource('aac') : null]
  output.addVideoTrack(seen)
  if (heard) output.addAudioTrack(heard)
  await output.start()
  for await (const packet of new EncodedPacketSink(video).packets()) await seen.add(packet, { decoderConfig })
  if (heard) for await (const packet of new EncodedPacketSink(audio!).packets()) await heard.add(packet, { decoderConfig: sound! })
  await output.finalize()
  return new Uint8Array(output.target.buffer!)
}

// The clips one after another, each whole or from one second to another, as one H.264 MP4 the size of the largest clip or
// of `frame`. A clip's sound is kept unless `ownSound` is false or it is `silent`, as loud as the others where somebody speaks
// (`spoken`, in seconds of the whole, and each clip's own, in seconds of the clip), and `laid` is heard with it: music goes down by itself under the voices.
// With `place` each clip's preview plays with it there; "under" makes the picture twice as large, and a clip that is itself
// a preview stands in the half of the previews. `subtitles`: the languages in which each clip's `cues` are drawn into its picture.
export async function joinVideos(
  clips: {
    bytes: Uint8Array
    from?: number | undefined
    to?: number | undefined
    spoken?: Span[]
    beside?: Beside | undefined
    cues?: Cue[] | undefined
    silent?: boolean | undefined
  }[],
  ownSound = true,
  laid: { bytes: Uint8Array; at: number; volume: number; music: boolean }[] = [],
  lines: Span[] = [],
  frame?: { width: number; height: number },
  onProgress?: (seconds: number) => void,
  { place, subtitles }: { place?: Place | undefined; subtitles?: Languages | undefined } = {},
): Promise<Uint8Array> {
  const [only, ...others] = clips
  const whole = only && others.length === 0 && !only.from && only.to === undefined && !only.beside && !only.silent
  const same = whole && ownSound && laid.length === 0 && !frame ? await asJoined(only.bytes) : null
  if (same) return same
  let seconds = 0
  const spoken = [...lines]
  const parts: { track: InputVideoTrack; at: number; from: number; to: number; sound: AudioBuffer | null; beside: Beside | undefined; cues: Cue[] }[] = []
  for (const [i, { bytes, from = 0, to, spoken: own = [], beside, cues = [], silent }] of clips.entries()) {
    const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) })
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw new Error(`clip ${i + 1} has no video`)
    const whole = await input.computeDuration()
    const end = Math.min(whole, to ?? whole)
    if (from >= end) throw new Error(`clip ${i + 1} is ${whole.toFixed(1)} seconds long: there is nothing of it from ${from} to ${end.toFixed(1)}`)
    parts.push({ track, at: seconds, from, to: end, sound: ownSound && !silent ? await soundOf(bytes) : null, beside, cues: subtitles ? cues : [] })
    spoken.push(...own.map((s) => ({ from: s.from + seconds - from, to: s.to + seconds - from })))
    seconds += end - from
  }
  const largest = parts.map((p) => p.track).reduce((a, b) => (b.displayWidth > a.displayWidth ? b : a))
  const { width, height } = frame ?? { width: largest.displayWidth, height: largest.displayHeight }
  // What is laid under them moves with the clips, so that it stays as loud beside them as it was asked for.
  const levels = levelsAmong([...parts.map(ownLevel(spoken)), null])
  const under = levels.at(-1)!
  const sounds: Parameters<typeof soundTogether>[0] = parts.flatMap(({ sound, at, from, to }, i) =>
    sound ? [{ sound, at, from, seconds: to - from, volume: ratio(levels[i]!) }] : [],
  )
  for (const [i, { bytes, at, volume, music }] of laid.entries()) {
    const sound = await soundOf(bytes)
    if (!sound) throw new Error(`sound ${i + 1} has no sound in it`)
    const loud = volume * ratio(under)
    sounds.push({ sound, at, volume: loud, duck: music && loud > 0 ? duckOf(channelsOf(sound), sound.sampleRate, 20 * Math.log10(loud)) : 0 })
  }
  await loadSubtitleFont(parts.flatMap((p) => p.cues))
  const size = place === 'under' ? withPreview({ width, height }) : { width, height }
  // The picture of the film alone, when it is only half of what is encoded.
  const own = place === 'under' ? new OffscreenCanvas(width, height).getContext('2d')! : null
  return encodeCanvas(size, undefined, sounds.length > 0 ? await soundTogether(sounds, seconds, spoken) : null, async (context, add) => {
    for (const { track, at, from, to, beside, cues } of parts) {
      const preview = beside && (await follow(beside.bytes))
      // A model's 16:9 is a few pixels off: such a clip fills the frame. One of another shape stands in it whole.
      const shape = track.displayWidth / track.displayHeight / (width / height)
      const fit = Math.abs(shape - 1) < 0.05 ? 'cover' : 'contain'
      for await (const sample of new VideoSampleSink(track).samples(from, to)) {
        context.fillRect(0, 0, size.width, size.height)
        const film = own ?? context
        film.fillRect(0, 0, width, height)
        sample.drawWithFit(film, { fit })
        const [x, y] = own && !beside ? previewAt({ width, height }) : [0, 0]
        if (own) context.drawImage(own.canvas, x, y)
        // The first picture may have begun before `from`.
        const begins = Math.max(from, sample.timestamp)
        const ends = Math.min(to, sample.timestamp + sample.duration)
        if (preview && place) drawBeside(context, { width, height }, await preview.at(beside.second(begins)), place)
        const now = cues.filter((c) => c.from <= begins + 1e-3 && begins + 1e-3 < c.to)
        if (subtitles && now.length > 0) drawSubtitles(context, { x, y, width, height }, now, subtitles)
        if (ends > begins) await add(at + begins - from, ends - begins)
        onProgress?.(at + ends - from)
        sample.close()
      }
      await preview?.end()
    }
  })
}

async function monoOf(sound: AudioBuffer, from: number, end: number, rate: number): Promise<Float32Array> {
  const mono = new OfflineAudioContext(1, Math.round((end - from) * rate), rate)
  const source = new AudioBufferSourceNode(mono, { buffer: sound })
  source.connect(mono.destination)
  source.start(0, from)
  return (await mono.startRendering()).getChannelData(0)
}

// What is heard from one second to another, as a mono WAV file.
export async function takeSound(bytes: Uint8Array, from: number, to: number | null): Promise<Uint8Array> {
  const sound = await soundOf(bytes)
  if (!sound) throw new Error('the file has no sound in it')
  const end = Math.min(sound.duration, to ?? sound.duration)
  if (from >= end) throw new Error(`the sound is ${sound.duration.toFixed(1)} seconds long`)
  return encodeWav(await monoOf(sound, from, end, sound.sampleRate), sound.sampleRate)
}

// One picture of a clip, at a second of it or, left out, its last, as a JPEG file.
export async function takeFrame(bytes: Uint8Array, at: number | null): Promise<Uint8Array> {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) })
  const track = await input.getPrimaryVideoTrack()
  if (!track) throw new Error('the file has no video in it')
  const seconds = await track.computeDuration()
  if (at !== null && at >= seconds) throw new Error(`the clip is ${seconds.toFixed(1)} seconds long`)
  // The first picture of a clip that was cut by a command may come a frame after its beginning.
  const sample = await new VideoSampleSink(track).getSample(Math.max(at ?? seconds, await track.getFirstTimestamp()))
  if (!sample) throw new Error('the clip has no picture there')
  const canvas = new OffscreenCanvas(track.displayWidth, track.displayHeight)
  sample.draw(canvas.getContext('2d')!, 0, 0, canvas.width, canvas.height)
  sample.close()
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 })).arrayBuffer())
}

const change = (a: Float32Array, b: Float32Array | undefined): number => (b ? a.reduce((sum, v, i) => sum + Math.abs(v - b[i]!), 0) / a.length : 0)
// Small grey copies of a video's pictures.
function greyCopies(width: number, height: number): (sample: VideoSample) => Float32Array {
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  return (sample) => {
    sample.draw(context, 0, 0, width, height)
    const { data } = context.getImageData(0, 0, width, height)
    return Float32Array.from({ length: width * height }, (_, i) => data[i * 4]! * 0.299 + data[i * 4 + 1]! * 0.587 + data[i * 4 + 2]! * 0.114)
  }
}

// How much each picture of a clip differs from the one before it and from the one before that, as the mean change of a
// small grey copy, to find its cuts by. `see`: called with every picture.
export async function measureFrames(bytes: Uint8Array, from = 0, to = Infinity, see?: (sample: VideoSample) => void): Promise<Measured> {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) })
  const track = await input.getPrimaryVideoTrack()
  if (!track) throw new Error('the file has no video in it')
  const grey = greyCopies(64, 36)
  const kept: Float32Array[] = []
  const measured: Measured = []
  for await (const sample of new VideoSampleSink(track).samples(from, to)) {
    const copy = grey(sample)
    if (kept.length > 0) measured.push({ at: sample.timestamp, step: change(copy, kept.at(-1)), over: change(copy, kept.at(-2)) })
    kept.push(copy)
    if (kept.length > 2) kept.shift()
    see?.(sample)
    sample.close()
  }
  return measured
}

// A picture out of the middle of a stretch of a clip, with every part of it covered in red in which nothing changes from
// the stretch's beginning to its end: rain that stands still on a window is not seen in pictures half a second apart.
const STILL = { width: 480, height: 270, cell: 30, grey: 8, share: 0.0005, apart: 0.25 }
export async function stillParts(bytes: Uint8Array, from: number, to: number): Promise<Uint8Array> {
  const { width, height, cell } = STILL
  const track = await new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) }).getPrimaryVideoTrack()
  if (!track) throw new Error('the file has no video in it')
  const grey = greyCopies(width, height)
  const across = width / cell
  const moved = new Float64Array(across * (height / cell))
  const kept: { at: number; copy: Float32Array }[] = []
  let pairs = 0
  for await (const sample of new VideoSampleSink(track).samples(from, to)) {
    const now = { at: sample.timestamp, copy: grey(sample) }
    sample.close()
    kept.push(now)
    while (kept[1] && now.at - kept[1].at >= STILL.apart - 1e-3) kept.shift()
    const before = kept[0]!
    if (now.at - before.at < STILL.apart - 1e-3) continue
    pairs += 1
    now.copy.forEach((v, i) => {
      if (Math.abs(v - before.copy[i]!) > STILL.grey) moved[Math.floor(i / width / cell) * across + Math.floor((i % width) / cell)]! += 1
    })
  }
  if (pairs === 0) throw new Error('the stretch is too short')
  const picture = await createImageBitmap(new Blob([(await takeFrame(bytes, (from + to) / 2)) as Uint8Array<ArrayBuffer>]))
  const canvas = new OffscreenCanvas(picture.width, picture.height)
  const context = canvas.getContext('2d')!
  context.drawImage(picture, 0, 0)
  const [w, h] = [(cell / width) * picture.width, (cell / height) * picture.height]
  picture.close()
  context.fillStyle = 'rgba(255, 0, 0, 0.45)'
  moved.forEach((n, i) => {
    if (n / (pairs * cell * cell) < STILL.share) context.fillRect((i % across) * w, Math.floor(i / across) * h, w, h)
  })
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer())
}

// The same of a part of a film, with how its camera moves, twelve times a second, and the beat of its sound.
export async function measureShots(
  bytes: Uint8Array,
  from: number,
  to: number,
): Promise<{ seconds: number; width: number; height: number; frames: Measured; steps: Step[]; beat: Beat | null }> {
  const track = await new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) }).getPrimaryVideoTrack()
  if (!track) throw new Error('the file has no video in it')
  const grey = greyCopies(GREY.width, GREY.height)
  const steps: Step[] = []
  let last: { at: number; copy: Float32Array } | null = null
  const frames = await measureFrames(bytes, from, to, (sample) => {
    const at = sample.timestamp
    if (last && at - last.at < 1 / 12 - 1e-3) return
    const copy = grey(sample)
    if (last) steps.push({ at, ...stepBetween(last.copy, copy) })
    last = { at, copy }
  })
  const sound = await soundOf(bytes)
  const end = Math.min(to, sound?.duration ?? 0)
  const beat = sound && end > from ? beatIn(await monoOf(sound, from, end, BEAT_RATE)) : null
  if (beat) beat.at = beat.at.map((s) => s + from)
  return { seconds: await track.computeDuration(), width: track.displayWidth, height: track.displayHeight, frames, steps, beat }
}

// Small pictures of a video at these seconds, as data URLs; null past its end.
export async function filmFrames(bytes: Uint8Array, seconds: number[], width: number): Promise<(string | null)[]> {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) })
  const track = await input.getPrimaryVideoTrack()
  if (!track) return seconds.map(() => null)
  const length = await track.computeDuration()
  const canvas = Object.assign(document.createElement('canvas'), { width, height: Math.round((width * track.displayHeight) / track.displayWidth) })
  const pictures: (string | null)[] = []
  for await (const sample of new VideoSampleSink(track).samplesAtTimestamps(seconds.filter((s) => s < length))) {
    if (sample) sample.draw(canvas.getContext('2d')!, 0, 0, canvas.width, canvas.height)
    sample?.close()
    pictures.push(sample ? canvas.toDataURL('image/jpeg', 0.8) : null)
  }
  return seconds.map((s, i) => (s < length ? (pictures[i] ?? null) : null))
}
