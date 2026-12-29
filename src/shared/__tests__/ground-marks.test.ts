import { describe, expect, it } from 'vitest'
import { groundMarks, type SoftGround } from '../ground-marks.js'
import type { SceneData } from '../operations.js'

const snow: SoftGround = { of: 'snow', from: [-5, 1], to: [5, 20], y: 0 }
const scene = (rides: boolean): SceneData => ({
  id: 's',
  lengthFrames: 101,
  entities: {
    Mei: { kind: 'character', clips: [], attachPoints: [], states: [] },
    bike: { kind: 'prop', clips: [], attachPoints: ['saddle'], states: [] },
  },
  startState: {
    transforms: { Mei: { position: [0, 0, 0], yawDeg: 0 }, bike: { position: [3, 0, 2], yawDeg: 90 } },
    propStates: {},
    attachments: rides ? { Mei: { entityId: 'bike', point: 'saddle' } } : {},
  },
  tracks: {
    [rides ? 'bike' : 'Mei']: [
      {
        op: 'move',
        id: 'go',
        entityId: rides ? 'bike' : 'Mei',
        keys: rides
          ? [
              { frame: 0, position: [3, 0, 2], yawDeg: 90 },
              { frame: 100, position: [-1, 0, 2], yawDeg: 90 },
            ]
          : [
              { frame: 0, position: [0, 0, 0], yawDeg: 0 },
              { frame: 100, position: [0, 0, 5], yawDeg: 0 },
            ],
      },
    ],
  },
})
const shapes = {
  Mei: { size: [0.5, 1.7, 0.3] as [number, number, number], attachPoints: {} },
  bike: {
    size: [0.6, 1, 1.75] as [number, number, number],
    attachPoints: { saddle: { position: [0, 1, 0] as [number, number, number], rotationDeg: [0, 0, 0] as [number, number, number] } },
    look: 'bicycle' as const,
  },
}
const marksOf = (rides: boolean, soft = [snow]): ReturnType<typeof groundMarks> =>
  groundMarks({ scene: scene(rides), shapes, fps: 25, world: { gravity: 9.81 } }, soft)

describe('marks in soft ground', () => {
  it('leaves a print for each step in the snow, left and right by turns, from the frame it is made', () => {
    const marks = marksOf(false)
    expect(marks.every((m) => m.by === 'Mei' && m.position[2] >= 1)).toBe(true)
    expect(marks.length).toBeGreaterThanOrEqual(5)
    expect(marks.length).toBeLessThanOrEqual(8)
    marks.forEach((m, i) => {
      if (i > 0) expect(Math.sign(m.position[0])).toBe(-Math.sign(marks[i - 1]!.position[0]))
      // She comes 5 cm further on every frame.
      expect(Math.abs(m.frame * 0.05 - m.position[2])).toBeLessThan(0.06)
    })
  })

  it('leaves the line of the wheels and no steps of who rides, and nothing on hard ground', () => {
    const marks = marksOf(true)
    expect(new Set(marks.map((m) => m.by))).toEqual(new Set(['bike']))
    // Two wheels over four metres, one mark every 12 cm.
    expect(marks.length).toBeGreaterThan(60)
    expect(marks.every((m) => Math.abs(m.position[2] - 2) < 0.01)).toBe(true)
    expect(marksOf(true, [])).toEqual([])
    // Snow lying half a metre lower is not touched.
    expect(marksOf(true, [{ ...snow, y: -0.5 }])).toEqual([])
  })
})
