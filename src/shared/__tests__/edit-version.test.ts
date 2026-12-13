import { describe, expect, it } from 'vitest'
import { cameraAt, moveCut, resolveSegments, validateEditVersion, type EditVersion } from '../edit-version.js'

const cut: EditVersion = {
  id: 'cut-a',
  shots: [
    { shotId: 'shot-1', startFrame: 0, cameraId: 'cam-wide' },
    { shotId: 'shot-2', startFrame: 72, cameraId: 'cam-face' },
    { shotId: 'shot-3', startFrame: 132, cameraId: 'cam-hands' },
  ],
}

describe('edit version', () => {
  it('derives each segment end from the next start and the scene end', () => {
    expect(resolveSegments(cut, 240)).toEqual([
      { shotId: 'shot-1', startFrame: 0, endFrame: 72, cameraId: 'cam-wide' },
      { shotId: 'shot-2', startFrame: 72, endFrame: 132, cameraId: 'cam-face' },
      { shotId: 'shot-3', startFrame: 132, endFrame: 240, cameraId: 'cam-hands' },
    ])
  })

  it('picks the camera of the segment that contains the frame', () => {
    expect(cameraAt(cut, 240, 0)).toBe('cam-wide')
    expect(cameraAt(cut, 240, 71)).toBe('cam-wide')
    expect(cameraAt(cut, 240, 72)).toBe('cam-face')
    expect(cameraAt(cut, 240, 239)).toBe('cam-hands')
  })

  it('rejects a frame outside the scene', () => {
    expect(() => cameraAt(cut, 240, 240)).toThrow(/outside the scene/)
    expect(() => cameraAt(cut, 240, -1)).toThrow(/outside the scene/)
  })

  it('keeps shot ids when a cut point moves', () => {
    const moved = moveCut(cut, 'shot-2', 80, 240)
    expect(moved.shots.map((s) => s.shotId)).toEqual(['shot-1', 'shot-2', 'shot-3'])
    expect(resolveSegments(moved, 240)[0]?.endFrame).toBe(80)
  })

  it('stays valid when the scene gets shorter or longer', () => {
    expect(validateEditVersion(cut, 300)).toEqual([])
    expect(resolveSegments(cut, 300).at(-1)?.endFrame).toBe(300)
  })

  it('reports why a version is invalid', () => {
    const late: EditVersion = { id: 'x', shots: [{ shotId: 's', startFrame: 5, cameraId: 'c' }] }
    expect(validateEditVersion(late, 240)).toContain('the first shot must start at frame 0')
    const unordered: EditVersion = {
      id: 'y',
      shots: [
        { shotId: 'a', startFrame: 0, cameraId: 'c' },
        { shotId: 'b', startFrame: 50, cameraId: 'c' },
        { shotId: 'c', startFrame: 50, cameraId: 'c' },
      ],
    }
    expect(validateEditVersion(unordered, 240)).toContain('shot c must start after shot b')
    const dup: EditVersion = {
      id: 'z',
      shots: [
        { shotId: 'a', startFrame: 0, cameraId: 'c' },
        { shotId: 'a', startFrame: 10, cameraId: 'c' },
      ],
    }
    expect(validateEditVersion(dup, 240)).toContain('shot id a is used twice')
    const tooLate: EditVersion = {
      id: 'w',
      shots: [
        { shotId: 'a', startFrame: 0, cameraId: 'c' },
        { shotId: 'b', startFrame: 240, cameraId: 'c' },
      ],
    }
    expect(validateEditVersion(tooLate, 240)).toContain('shot b starts at or after the scene end (240)')
    expect(validateEditVersion({ id: 'e', shots: [] }, 240)).toContain('an edit version needs at least one shot')
  })

  it('refuses to move a cut point past its neighbours', () => {
    expect(() => moveCut(cut, 'shot-2', 140, 240)).toThrow(/shot shot-3 must start after shot shot-2/)
    expect(() => moveCut(cut, 'shot-1', 10, 240)).toThrow(/the first shot must start at frame 0/)
    expect(() => moveCut(cut, 'shot-3', 240, 240)).toThrow(/starts at or after the scene end/)
  })
})
