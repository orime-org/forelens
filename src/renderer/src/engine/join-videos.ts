import { ALL_FORMATS, AudioSampleSink, AudioSampleSource, BufferSource, BufferTarget, CanvasSource, getFirstEncodableAudioCodec, Input, Mp4OutputFormat, Output, QUALITY_HIGH, VideoSampleSink } from 'mediabunny'

// The clips of a scene one after another, as one H.264 MP4 the size of the first clip; a clip's sound is kept when the
// clips have sound.
export async function joinVideos(clips: Uint8Array[]): Promise<Uint8Array> {
  const inputs = clips.map((bytes) => new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) }))
  const first = await inputs[0]!.getPrimaryVideoTrack()
  if (!first) throw new Error('the first clip has no video')
  const width = first.displayWidth
  const height = first.displayHeight
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')!
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() })
  const video = new CanvasSource(canvas, { codec: 'avc', bitrate: QUALITY_HIGH })
  output.addVideoTrack(video)
  const withSound = (await Promise.all(inputs.map((i) => i.getPrimaryAudioTrack()))).some(Boolean)
  const codec = withSound ? await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: 48000 }) : null
  const audio = codec ? new AudioSampleSource({ codec, bitrate: QUALITY_HIGH }) : null
  if (audio) output.addAudioTrack(audio)
  await output.start()
  let offset = 0
  for (const input of inputs) {
    const track = await input.getPrimaryVideoTrack()
    if (!track) continue
    const length = await input.computeDuration()
    for await (const sample of new VideoSampleSink(track).samples()) {
      sample.draw(context, 0, 0, width, height)
      await video.add(offset + sample.timestamp, sample.duration)
      sample.close()
    }
    const sound = audio ? await input.getPrimaryAudioTrack() : null
    if (audio && sound) {
      for await (const sample of new AudioSampleSink(sound).samples()) {
        sample.setTimestamp(offset + sample.timestamp)
        await audio.add(sample)
        sample.close()
      }
    }
    offset += length
  }
  await output.finalize()
  return new Uint8Array(output.target.buffer!)
}
