import { describe, expect, it } from 'vitest'
import { readingSample } from '../../shared/samples/reading.js'
import { coverOpen, cutsOpen } from '../cuts.js'

describe('a cut', () => {
  // Mei stands at the middle; each camera is this many degrees round her and this many metres away.
  const said = (first: [number, number], second: [number, number], more: { jump?: string; madeBy?: 'code' } = {}): string[] => {
    const b = readingSample()
    const [one, two] = b.cut.shots
    b.scene.startState.transforms['mei'] = { position: [0, 0, 0], yawDeg: 0 }
    b.scene.tracks = {}
    b.room = null
    const [{ sensor }] = b.cameras as [(typeof b.cameras)[0]]
    b.cameras = [first, second].map(([degrees, away], i) => {
      const turn = (degrees * Math.PI) / 180
      return { id: `c${i}`, sensor, position: [Math.sin(turn) * away, 1, Math.cos(turn) * away], target: [0, 1, 0], focalLength: 24 }
    })
    b.cut.shots = [
      { ...one!, cameraId: 'c0' },
      { ...two!, cameraId: 'c1', ...more },
    ]
    return cutsOpen(b)
  }

  it('goes to a clearly different picture: thirty degrees round, or a size nearer', () => {
    expect([said([0, 4], [40, 4]), said([0, 4], [7, 2])]).toEqual([[], []])
    expect(said([0, 4], [7, 4.2])).toHaveLength(1)
    expect(said([0, 4], [7, 4.2])[0]).toMatch(/the camera is 7° further round .* 0\.9\d times as large/)
  })
  it('never goes to the picture it comes from, unless the user wants the jump or code draws a side', () => {
    expect(said([0, 4], [0, 4])).toHaveLength(1)
    expect(said([0, 4], [0, 4])[0]).toContain('goes from a picture to the same picture')
    expect(said([0, 4], [0, 4], { jump: 'let it jump, like a music video' })).toEqual([])
    expect(said([0, 4], [0, 4], { madeBy: 'code' })).toEqual([])
  })
  it('in the sample is one of these', () => expect(cutsOpen(readingSample())).toEqual([]))
})

describe('something close before the camera', () => {
  // Mei stands so far before a camera that looks past her for this many frames, and is out of the picture then.
  const said = (frames: number, away: number): string[] => {
    const b = readingSample()
    const [one] = b.cut.shots
    b.scene.tracks = {}
    b.room = null
    b.scene.startState.transforms['mei'] = { position: [0, 0, 0], yawDeg: 0 }
    const [{ sensor }] = b.cameras as [(typeof b.cameras)[0]]
    const beside = (x: number, frame: number) => ({ frame, position: [x, 1, away] as [number, number, number], target: [x, 1, -8] as [number, number, number] })
    b.cameras = [
      {
        id: 'c0',
        sensor,
        position: [0, 1, away],
        target: [0, 1, -8],
        focalLength: 85,
        moves: [beside(0, 0), beside(0, frames - 2), beside(0, frames - 1), beside(6, frames), beside(6, frames + 1)],
      },
    ]
    b.cut.shots = [{ ...one!, cameraId: 'c0', startFrame: 0 }]
    return coverOpen(b)
  }

  it('may fill the picture for less than a second, and no longer', () => {
    const { fps } = readingSample()
    expect(said(Math.round(fps / 2), 0.6)).toEqual([])
    expect(said(fps * 2, 0.6)).toHaveLength(1)
    expect(said(fps * 2, 0.6)[0]).toMatch(/^From 0\.00 to 1\.\d\d s .* close before the camera fills the picture/)
  })
  it('may stand before a part of it as long as it likes', () => expect(said(readingSample().fps * 2, 3.5)).toEqual([]))
  it('is nowhere in the sample', () => expect(coverOpen(readingSample())).toEqual([]))
})
