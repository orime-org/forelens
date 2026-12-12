import { describe, expect, it } from 'vitest'
import { CameraSchema } from '../camera.js'
import { validateEditVersion } from '../edit-version.js'
import { evaluateFrame } from '../evaluate.js'
import { applyOperation } from '../operations.js'
import { readingSample } from '../samples/reading.js'

describe('the reading sample', () => {
  const s = readingSample()

  it('is built only from operations that pass validation', () => {
    const rebuilt = s.operations.reduce(applyOperation, { ...s.scene, tracks: {} })
    expect(rebuilt.tracks).toEqual(s.scene.tracks)
  })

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
})
