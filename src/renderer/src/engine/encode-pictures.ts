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

// The sounds, each from its second on and as loud as its volume, whole or `seconds` of it from its own second `from`, as
// one sound of `seconds`.
export function soundTogether(
  sounds: { sound: AudioBuffer; at: number; volume?: number; from?: number; seconds?: number }[],
  seconds: number,
): Promise<AudioBuffer> {
  const mix = new OfflineAudioContext(2, Math.max(1, Math.round(seconds * SAMPLE_RATE)), SAMPLE_RATE)
  for (const { sound, at, volume = 1, from = 0, seconds: part = sound.duration } of sounds) {
    const source = new AudioBufferSourceNode(mix, { buffer: sound })
    source.connect(new GainNode(mix, { gain: volume })).connect(mix.destination)
    source.start(at, from, part)
  }
  return mix.startRendering()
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
