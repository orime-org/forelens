import { describe, expect, it } from 'vitest'
import { CameraSchema } from '../camera.js'
import { validateEditVersion } from '../edit-version.js'
import { evaluateFrame } from '../evaluate.js'
import { readingPulseFrames, readingSample } from '../samples/reading.js'

describe('the reading sample', () => {
  const s = readingSample()

  it('has a valid cut and valid cameras that the cut refers to', () => {
    expect(validateEditVersion(s.cut, s.scene.lengthFrames)).toEqual([])
    for (const c of s.cameras) expect(() => CameraSchema.parse(c)).not.toThrow()
    const ids = new Set(s.cameras.map((c) => c.id))
    for (const shot of s.cut.shots) expect(ids.has(shot.cameraId)).toBe(true)
  })

  it('has a white-model shape with every attach point the scene uses', () => {
    for (const [id, entity] of Object.entries(s.scene.entities)) {
      const shape = s.shapes[id]
      expect(shape, id).toBeDefined()
      for (const p of entity.attachPoints) expect(shape!.attachPoints[p], `${id}.${p}`).toBeDefined()
    }
  })

  it('evaluates every frame', () => {
    for (let t = 0; t < s.scene.lengthFrames; t++) expect(() => evaluateFrame(s.scene, t)).not.toThrow()
    expect(evaluateFrame(s.scene, 210).letter).toMatchObject({ state: 'open', attachedTo: { entityId: 'lin', point: 'hand_r' } })
  })

  it('has Lin and Mei, the props and cameras of the scene', () => {
    const s = readingSample()
    const kinds = Object.entries(s.scene.entities)
    expect(kinds.filter(([, e]) => e.kind === 'character')).toHaveLength(2)
    expect(Object.keys(s.scene.entities)).toEqual(expect.arrayContaining(['letter', 'chair', 'table', 'door', 'lamp']))
    expect(s.cameras.length).toBeGreaterThanOrEqual(4)
    expect(s.cameras.length).toBeLessThanOrEqual(6)
    for (const [id] of kinds) expect(s.names[id], id).toBeTruthy()
  })

  it('moves everyone in it', () => {
    const s = readingSample()
    for (const id of Object.keys(s.scene.entities).filter((id) => s.scene.entities[id]!.kind === 'character')) {
      expect(
        s.scene.tracks[id]?.some((o) => o.op === 'move'),
        id,
      ).toBe(true)
    }
  })

  it('turns Lin 15 degrees to the left in her seat once she has the letter, without moving her', () => {
    const at = (frame: number) => evaluateFrame(s.scene, frame).lin!
    const { startFrame, endFrame } = s.spans.linTurn!
    expect(startFrame / s.fps).toBeCloseTo(7, 0)
    expect(at(startFrame).yawDeg).toBeCloseTo(180, 3)
    expect(at(endFrame).yawDeg).toBeCloseTo(195, 3)
    expect(at(endFrame + 24).yawDeg).toBeCloseTo(195, 3)
    expect(at(endFrame).position).toEqual(at(startFrame).position)
  })

  it('sets the door in the back wall, with Mei outside the room until she comes through the doorway', () => {
    const room = s.room!
    const door = s.scene.startState.transforms.door!.position
    expect(door[2]).toBe(room.min[2])
    const opening = room.openings.find((o) => o.wall === 'minZ')!
    expect(door[0]).toBeGreaterThan(opening.from)
    expect(door[0]).toBeLessThan(opening.to)
    const mei = (frame: number) => evaluateFrame(s.scene, frame).mei!.position
    expect(mei(60)[2]).toBeLessThan(room.min[2])
    // Where she crosses the back wall she is inside the doorway.
    for (let f = 60; f < s.spans.meiEnter!.endFrame; f++) {
      const [a, b] = [mei(f), mei(f + 1)]
      if (a[2] < room.min[2] && b[2] >= room.min[2]) {
        expect(a[0]).toBeGreaterThan(opening.from)
        expect(a[0]).toBeLessThan(opening.to)
      }
    }
  })

  it('lists pulses at least 0.1 s apart, so each clip start and marker is heard on its own', () => {
    const frames = readingPulseFrames()
    for (let i = 1; i < frames.length; i++) expect((frames[i]! - frames[i - 1]!) / s.fps, `after frame ${frames[i - 1]}`).toBeGreaterThanOrEqual(0.1)
  })
})
