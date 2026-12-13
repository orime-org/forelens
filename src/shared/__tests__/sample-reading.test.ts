import { describe, expect, it } from 'vitest'
import { CameraSchema } from '../camera.js'
import { validateEditVersion } from '../edit-version.js'
import { evaluateFrame } from '../evaluate.js'
import { readingSample } from '../samples/reading.js'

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
    expect(evaluateFrame(s.scene, 200).letter).toMatchObject({ state: 'open', attachedTo: { entityId: 'lin', point: 'hand_r' } })
  })

  it('has the cast, props and cameras the engine prototype is measured on (design section 3)', () => {
    const s = readingSample()
    const kinds = Object.entries(s.scene.entities)
    expect(kinds.filter(([, e]) => e.kind === 'character')).toHaveLength(3)
    expect(Object.keys(s.scene.entities)).toEqual(expect.arrayContaining(['letter', 'chair', 'table', 'door', 'lamp']))
    expect(s.cameras.length).toBeGreaterThanOrEqual(4)
    expect(s.cameras.length).toBeLessThanOrEqual(6)
    expect(s.scene.entities.door!.states).toEqual(['closed', 'open'])
    for (const [id] of kinds) expect(s.names[id], id).toBeTruthy()
  })

  it('moves all three people', () => {
    const s = readingSample()
    for (const id of Object.keys(s.scene.entities).filter((id) => s.scene.entities[id]!.kind === 'character')) {
      expect(s.scene.tracks[id]?.some((o) => o.op === 'move'), id).toBe(true)
    }
  })

  it('turns Lin 15 degrees to the left at 3.5 s without moving her', () => {
    const at = (frame: number) => evaluateFrame(s.scene, frame).lin!
    expect(at(84).yawDeg).toBe(180)
    expect(at(96).yawDeg).toBe(195)
    expect(at(120).yawDeg).toBe(195)
    expect(at(96).position).toEqual(at(84).position)
  })

  it('sets the door in the back wall, with Mei outside the room until she comes through the doorway', () => {
    const { room } = s
    const door = s.scene.startState.transforms.door!.position
    expect(door[2]).toBe(room.min[2])
    const opening = room.openings.find((o) => o.wall === 'minZ')!
    expect(door[0]).toBeGreaterThan(opening.from)
    expect(door[0]).toBeLessThan(opening.to)
    const mei = (frame: number) => evaluateFrame(s.scene, frame).mei!.position
    expect(mei(60)[2]).toBeLessThan(room.min[2])
    // Where she crosses the back wall she is inside the doorway.
    for (let f = 60; f < 108; f++) {
      const [a, b] = [mei(f), mei(f + 1)]
      if (a[2] < room.min[2] && b[2] >= room.min[2]) {
        expect(a[0]).toBeGreaterThan(opening.from)
        expect(a[0]).toBeLessThan(opening.to)
      }
    }
  })

  it('swings the door into the room about its hinge, clear of the doorway', () => {
    const { room } = s
    const opening = room.openings.find((o) => o.wall === 'minZ')!
    const open = evaluateFrame(s.scene, 72).door!
    expect(open.yawDeg).toBe(90)
    // The open door lies along the side of the doorway, inside the room.
    expect(open.position[0]).toBeLessThan(opening.from + 0.1)
    expect(open.position[2]).toBeGreaterThan(room.min[2])
  })
})

