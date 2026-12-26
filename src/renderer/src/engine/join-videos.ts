import { ALL_FORMATS, BufferSource, Input, VideoSampleSink, type InputVideoTrack } from 'mediabunny'
import { encodeWav } from '../../../shared/sound.js'
import { encodeCanvas, soundOf, soundTogether } from './encode-pictures.js'

// The clips of a scene one after another, each whole or from one second to another, as one H.264 MP4 the size of the
// largest clip. A clip's sound is kept unless
// `ownSound` is false, and `laid` is heard with it.
export async function joinVideos(
  clips: { bytes: Uint8Array; from?: number | undefined; to?: number | undefined }[],
  ownSound = true,
  laid: { bytes: Uint8Array; at: number; volume: number }[] = [],
): Promise<Uint8Array> {
  let seconds = 0
  const parts: { track: InputVideoTrack; at: number; from: number; to: number; sound: AudioBuffer | null }[] = []
  for (const [i, { bytes, from = 0, to }] of clips.entries()) {
    const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) })
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw new Error(`clip ${i + 1} has no video`)
    const whole = await input.computeDuration()
    const end = Math.min(whole, to ?? whole)
    if (from >= end) throw new Error(`clip ${i + 1} is ${whole.toFixed(1)} seconds long: there is nothing of it from ${from} to ${end.toFixed(1)}`)
    parts.push({ track, at: seconds, from, to: end, sound: ownSound ? await soundOf(bytes) : null })
    seconds += end - from
  }
  const { displayWidth: width, displayHeight: height } = parts.map((p) => p.track).reduce((a, b) => (b.displayWidth > a.displayWidth ? b : a))
  const sounds: Parameters<typeof soundTogether>[0] = parts.flatMap(({ sound, at, from, to }) => (sound ? [{ sound, at, from, seconds: to - from }] : []))
  for (const [i, { bytes, at, volume }] of laid.entries()) {
    const sound = await soundOf(bytes)
    if (!sound) throw new Error(`sound ${i + 1} has no sound in it`)
    sounds.push({ sound, at, volume })
  }
  return encodeCanvas({ width, height }, undefined, sounds.length > 0 ? await soundTogether(sounds, seconds) : null, async (context, add) => {
    for (const { track, at, from, to } of parts) {
      for await (const sample of new VideoSampleSink(track).samples(from, to)) {
        sample.draw(context, 0, 0, width, height)
        // The first picture may have begun before `from`.
        const begins = Math.max(from, sample.timestamp)
        const ends = Math.min(to, sample.timestamp + sample.duration)
        if (ends > begins) await add(at + begins - from, ends - begins)
        sample.close()
      }
    }
  })
}

// What is heard from one second to another, as a mono WAV file.
export async function takeSound(bytes: Uint8Array, from: number, to: number | null): Promise<Uint8Array> {
  const sound = await soundOf(bytes)
  if (!sound) throw new Error('the file has no sound in it')
  const end = Math.min(sound.duration, to ?? sound.duration)
  if (from >= end) throw new Error(`the sound is ${sound.duration.toFixed(1)} seconds long`)
  const mono = new OfflineAudioContext(1, Math.round((end - from) * sound.sampleRate), sound.sampleRate)
  const source = new AudioBufferSourceNode(mono, { buffer: sound })
  source.connect(mono.destination)
  source.start(0, from)
  return encodeWav((await mono.startRendering()).getChannelData(0), sound.sampleRate)
}

// One picture of a clip, at a second of it or, left out, its last, as a JPEG file.
export async function takeFrame(bytes: Uint8Array, at: number | null): Promise<Uint8Array> {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) })
  const track = await input.getPrimaryVideoTrack()
  if (!track) throw new Error('the file has no video in it')
  const seconds = await track.computeDuration()
  if (at !== null && at >= seconds) throw new Error(`the clip is ${seconds.toFixed(1)} seconds long`)
  const sample = await new VideoSampleSink(track).getSample(at ?? seconds)
  if (!sample) throw new Error('the clip has no picture there')
  const canvas = new OffscreenCanvas(track.displayWidth, track.displayHeight)
  sample.draw(canvas.getContext('2d')!, 0, 0, canvas.width, canvas.height)
  sample.close()
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 })).arrayBuffer())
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
