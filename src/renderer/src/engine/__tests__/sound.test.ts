import { describe, expect, it } from 'vitest'
import { loadSoundBuffers } from '../sound.js'

describe('loadSoundBuffers', () => {
  it('keeps the clips that load and names the ones that do not', async () => {
    const ctx = { decodeAudioData: async (b: ArrayBuffer) => ({ duration: b.byteLength }) as unknown as AudioBuffer } as BaseAudioContext
    const read = async (file: string): Promise<Uint8Array> => {
      if (file === 'gone.wav') throw new Error('ENOENT: gone.wav')
      return new Uint8Array(4)
    }
    const result = await loadSoundBuffers(ctx, [
      { id: 'a', track: 'music', file: 'a.wav', startFrame: 0 },
      { id: 'b', track: 'sfx', file: 'gone.wav', startFrame: 10 },
    ], read)
    expect(Object.keys(result.buffers)).toEqual(['a'])
    expect(result.missing).toEqual(['b'])
  })
})
