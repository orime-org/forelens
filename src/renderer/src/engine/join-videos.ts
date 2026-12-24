import { ALL_FORMATS, BufferSource, Input, VideoSampleSink, type InputVideoTrack } from 'mediabunny'
import { encodeWav } from '../../../shared/sound.js'
import { encodeCanvas, soundOf, soundTogether } from './encode-pictures.js'

// The clips of a scene one after another, as one H.264 MP4 the size of the largest clip. A clip's sound is kept unless
// `ownSound` is false, and `laid` is heard with it.
export async function joinVideos(clips: Uint8Array[], ownSound = true, laid: { bytes: Uint8Array; at: number; volume: number }[] = []): Promise<Uint8Array> {
  let seconds = 0
  const parts: { track: InputVideoTrack; at: number; sound: AudioBuffer | null }[] = []
  for (const [i, bytes] of clips.entries()) {
    const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) })
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw new Error(`clip ${i + 1} has no video`)
    parts.push({ track, at: seconds, sound: ownSound ? await soundOf(bytes) : null })
    seconds += await input.computeDuration()
  }
  const { displayWidth: width, displayHeight: height } = parts.map((p) => p.track).reduce((a, b) => (b.displayWidth > a.displayWidth ? b : a))
  const sounds: Parameters<typeof soundTogether>[0] = parts.flatMap(({ sound, at }) => (sound ? [{ sound, at }] : []))
  for (const [i, { bytes, at, volume }] of laid.entries()) {
    const sound = await soundOf(bytes)
    if (!sound) throw new Error(`sound ${i + 1} has no sound in it`)
    sounds.push({ sound, at, volume })
  }
  return encodeCanvas({ width, height }, undefined, sounds.length > 0 ? await soundTogether(sounds, seconds) : null, async (context, add) => {
    for (const { track, at } of parts) {
      for await (const sample of new VideoSampleSink(track).samples()) {
        sample.draw(context, 0, 0, width, height)
        await add(at + sample.timestamp, sample.duration)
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
