import { describe, expect, it } from 'vitest'
import { readingSample } from '../samples/reading.js'

describe('reading sample', () => {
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
