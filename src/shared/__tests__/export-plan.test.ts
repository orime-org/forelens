import { describe, expect, it } from 'vitest'
import { exportFileName, exportPlan } from '../export-plan.js'
import { roomBounds } from '../room.js'
import { prototypeScene } from '../samples/prototype.js'
import { readingSample } from '../samples/reading.js'

describe('exportPlan', () => {
  const s = readingSample()

  it('follows the final cut frame by frame for the white-model video', () => {
    const plan = exportPlan(s, { kind: 'cut' })
    expect(plan).toHaveLength(s.scene.lengthFrames)
    const [, s2, s3, s4, s5] = s.cut.shots.map((shot) => shot.startFrame)
    expect(plan[0]).toBe('cam-a')
    expect(plan[s2! - 1]).toBe('cam-a')
    expect(plan[s2!]).toBe('cam-d')
    expect(plan[s3!]).toBe('cam-c')
    expect(plan[s4!]).toBe('cam-b')
    expect(plan[s5!]).toBe('cam-f')
    expect(plan.at(-1)).toBe('cam-f')
  })

  it('stays on one camera for a per-camera export', () => {
    expect(new Set(exportPlan(s, { kind: 'camera', cameraId: 'cam-b' }))).toEqual(new Set(['cam-b']))
  })

  it('rejects a camera that is not in the scene', () => {
    expect(() => exportPlan(s, { kind: 'camera', cameraId: 'cam-z' })).toThrow(/cam-z is not a camera in this scene/)
  })
})

describe('exportFileName', () => {
  it('names the file after the scene, the target and the time', () => {
    const at = new Date('2026-12-12T07:10:05Z')
    expect(exportFileName({ kind: 'cut', sceneId: 'reading' }, at)).toBe('reading-cut-20261212-071005.mp4')
    expect(exportFileName({ kind: 'beside', sceneId: 'reading' }, at)).toBe('reading-beside-20261212-071005.mp4')
    expect(exportFileName({ kind: 'camera', sceneId: 'reading', cameraId: 'cam-b' }, at)).toBe('reading-cam-b-20261212-071005.mp4')
  })

  it('refuses ids that could leave the exports folder', () => {
    expect(() => exportFileName({ kind: 'cut', sceneId: '../x' }, new Date())).toThrow(/unsafe/)
    expect(() => exportFileName({ kind: 'camera', sceneId: 'reading', cameraId: 'a/b' }, new Date())).toThrow(/unsafe/)
  })
})

describe('roomBounds', () => {
  it('encloses every entity with a two-metre margin and a 2.8 m ceiling', () => {
    expect(roomBounds(prototypeScene().scene)).toEqual({ min: [-1.95 - 2, 0, -3.8], max: [5, 2.8, 4], openings: [] })
  })

  it('is a room around the origin for a scene with no entities', () => {
    const empty = { ...readingSample().scene, entities: {}, startState: { transforms: {}, attachments: {}, propStates: {} }, tracks: {} }
    expect(roomBounds(empty)).toEqual({ min: [-2, 0, -2], max: [2, 2.8, 2], openings: [] })
  })
})

describe('the name of a whole film', () => {
  it('is what the project is called, without what a file name cannot hold', () => {
    const at = new Date('2026-12-12T07:10:05Z')
    expect(exportFileName({ kind: 'film', title: '../面馆: 夜 / 1' }, at)).toBe('面馆-夜-1-20261212-071005.mp4')
    expect(exportFileName({ kind: 'film', title: '…' }, at)).toBe('film-20261212-071005.mp4')
  })
})
