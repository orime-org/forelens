import { describe, expect, it } from 'vitest'
import { audioClockFrame, loadSoundBuffers } from '../sound.js'

describe('loadSoundBuffers', () => {
  it('keeps the clips that load and leaves out the ones that do not', async () => {
    const ctx = { decodeAudioData: async (b: ArrayBuffer) => ({ duration: b.byteLength }) as unknown as AudioBuffer } as BaseAudioContext
    const read = async ({ file }: { file?: string | undefined }): Promise<Uint8Array> => {
      if (file === 'gone.wav') throw new Error('ENOENT: gone.wav')
      return new Uint8Array(4)
    }
    const buffers = await loadSoundBuffers(
      ctx,
      [
        { id: 'a', track: 'music', file: 'a.wav', startFrame: 0 },
        { id: 'b', track: 'sfx', file: 'gone.wav', startFrame: 10 },
      ],
      read,
    )
    expect(Object.keys(buffers)).toEqual(['a'])
  })
})

describe('audioClockFrame', () => {
  const ctx = (currentTime: number, outputLatency: number): AudioContext => ({ currentTime, outputLatency }) as AudioContext

  it('holds the start frame until the first sound reaches the speakers', () => {
    expect(audioClockFrame(ctx(10.02, 0.03), 10, 48, 24, 240)).toEqual({ frame: 48, ended: false })
  })

  it('shows the frame whose sound is being heard now', () => {
    // 0.5 s heard after start = 12 frames at 24 fps.
    expect(audioClockFrame(ctx(10.53, 0.03), 10, 48, 24, 240)).toEqual({ frame: 60, ended: false })
  })

  it('lags the audio clock by the time sound takes to reach the speakers', () => {
    // 0.43 s heard after start = 10 frames; without the 0.1 s output latency it would be 12.
    expect(audioClockFrame(ctx(10.53, 0.1), 10, 48, 24, 240)).toEqual({ frame: 58, ended: false })
  })

  it('ends at the last frame', () => {
    expect(audioClockFrame(ctx(30, 0.03), 10, 48, 24, 240)).toEqual({ frame: 239, ended: true })
  })
})
