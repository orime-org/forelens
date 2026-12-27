import {
  ALL_FORMATS,
  AudioBufferSink,
  AudioBufferSource,
  BufferSource,
  BufferTarget,
  CanvasSource,
  getFirstEncodableAudioCodec,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
} from 'mediabunny'
import { limit, ratio, together, type Span } from '../../../shared/loudness.js'

const SAMPLE_RATE = 48000

// The whole sound of a sound or video file; null when it has none.
export async function soundOf(bytes: Uint8Array): Promise<AudioBuffer | null> {
  const track = await new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) }).getPrimaryAudioTrack()
  if (!track) return null
  const whole = new AudioBuffer({
    length: Math.max(1, Math.ceil((await track.computeDuration()) * track.sampleRate)),
    numberOfChannels: track.numberOfChannels,
    sampleRate: track.sampleRate,
  })
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
    const at = Math.round(timestamp * track.sampleRate)
    for (let c = 0; c < whole.numberOfChannels; c++) whole.copyToChannel(buffer.getChannelData(c).subarray(Math.max(0, -at)), c, Math.max(0, at))
  }
  return whole
}

export const channelsOf = (sound: AudioBuffer): Float32Array[] => Array.from({ length: sound.numberOfChannels }, (_, c) => sound.getChannelData(c))

// A sound that begins or ends in the middle of a wave clicks.
const EDGE = 0.01

// While somebody speaks a sound is `duck` decibels lower, and between two lines half as much.
function duckUnder(gain: AudioParam, volume: number, duck: number, spoken: Span[]): void {
  let now = volume
  const go = (from: number, to: number, decibels: number): void => {
    gain.setValueAtTime(now, Math.max(0, from))
    now = volume * ratio(decibels)
    gain.linearRampToValueAtTime(now, Math.max(EDGE, to))
  }
  for (const [i, s] of spoken.entries()) {
    go(s.from - 0.3, s.from, duck)
    go(s.to, s.to + 0.6, i === spoken.length - 1 ? 0 : duck / 2)
  }
}

// The sounds, each from its second on and as loud as its volume, whole or `seconds` of it from its own second `from`, as
// one sound of `seconds`. One with a `duck` goes down by it in the seconds that are `spoken`.
export async function soundTogether(
  sounds: { sound: AudioBuffer; at: number; volume?: number; from?: number; seconds?: number; duck?: number }[],
  seconds: number,
  spoken: Span[] = [],
): Promise<AudioBuffer> {
  const mix = new OfflineAudioContext(2, Math.max(1, Math.round(seconds * SAMPLE_RATE)), SAMPLE_RATE)
  for (const { sound, at, volume = 1, from = 0, seconds: part = sound.duration, duck = 0 } of sounds) {
    const source = new AudioBufferSourceNode(mix, { buffer: sound })
    const loud = new GainNode(mix, { gain: volume })
    if (duck < 0) duckUnder(loud.gain, volume, duck, together(spoken))
    const edges = new GainNode(mix, { gain: 0 })
    const end = Math.min(seconds, at + Math.min(part, sound.duration - from))
    edges.gain.setValueAtTime(0, at)
    edges.gain.linearRampToValueAtTime(1, at + EDGE)
    edges.gain.setValueAtTime(1, Math.max(at + EDGE, end - EDGE))
    edges.gain.linearRampToValueAtTime(0, Math.max(at + EDGE * 2, end))
    source.connect(loud).connect(edges).connect(mix.destination)
    source.start(at, from, part)
  }
  const mixed = await mix.startRendering()
  limit(channelsOf(mixed), SAMPLE_RATE)
  return mixed
}

// An H.264 MP4 of what `draw` paints on the canvas, with a sound; `draw` calls `add` after each picture.
export async function encodeCanvas(
  size: { width: number; height: number },
  frameRate: number | undefined,
  sound: AudioBuffer | null,
  draw: (context: OffscreenCanvasRenderingContext2D, add: (at: number, seconds: number) => Promise<void>) => Promise<void>,
): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(size.width, size.height)
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() })
  const video = new CanvasSource(canvas, { codec: 'avc', bitrate: QUALITY_HIGH })
  output.addVideoTrack(video, frameRate === undefined ? {} : { frameRate })
  const codec = sound ? await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: SAMPLE_RATE }) : null
  const audio = codec ? new AudioBufferSource({ codec, bitrate: QUALITY_HIGH }) : null
  if (audio) output.addAudioTrack(audio)
  await output.start()
  if (audio) await audio.add(sound!)
  await draw(canvas.getContext('2d')!, (at, seconds) => video.add(at, seconds))
  await output.finalize()
  return new Uint8Array(output.target.buffer!)
}

// Pictures one after another as a video.
export async function encodePictures(pictures: Uint8Array[], fps: number, sound: Uint8Array | null): Promise<Uint8Array> {
  const read = (bytes: Uint8Array): Promise<ImageBitmap> => createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }))
  const first = await read(pictures[0]!)
  const heard = sound && (await soundOf(sound))
  if (sound && !heard) throw new Error('the sound file has no sound in it')
  return encodeCanvas(first, fps, heard && (await soundTogether([{ sound: heard, at: 0 }], pictures.length / fps)), async (context, add) => {
    for (const [i, bytes] of pictures.entries()) {
      const picture = await read(bytes)
      context.drawImage(picture, 0, 0)
      picture.close()
      await add(i / fps, 1 / fps)
    }
  })
}
