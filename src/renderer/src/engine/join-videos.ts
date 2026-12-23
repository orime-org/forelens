import { ALL_FORMATS, BufferSource, Input, VideoSampleSink, type InputVideoTrack } from 'mediabunny'
import { encodeCanvas, soundOf, soundTogether } from './encode-pictures.js'

// The clips of a scene one after another, as one H.264 MP4 the size of the largest clip; a clip's sound is kept, and a
// clip without any is silent.
export async function joinVideos(clips: Uint8Array[]): Promise<Uint8Array> {
  let seconds = 0
  const parts: { track: InputVideoTrack; at: number; sound: AudioBuffer | null }[] = []
  for (const [i, bytes] of clips.entries()) {
    const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) })
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw new Error(`clip ${i + 1} has no video`)
    parts.push({ track, at: seconds, sound: await soundOf(bytes) })
    seconds += await input.computeDuration()
  }
  const { displayWidth: width, displayHeight: height } = parts.map((p) => p.track).reduce((a, b) => (b.displayWidth > a.displayWidth ? b : a))
  const sounds = parts.flatMap(({ sound, at }) => (sound ? [{ sound, at }] : []))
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
