import { describe, expect, it } from 'vitest'
import { lookOf } from '../look.js'
import { SceneLightSchema } from '../scene-file.js'

describe('what a prop is drawn as', () => {
  it("is told by the last word of its prefab's name, so that a part of a door is not drawn as a door", () => {
    expect(
      ['chair', 'reading-chair', 'lobby-coffee-table', 'floor-lamp', 'old-floor-lamp', 'toast', 'shop-door', 'shop-door-pull', 'door-bell'].map(lookOf),
    ).toEqual(['chair', 'chair', 'table', 'floor-lamp', 'floor-lamp', undefined, 'door', undefined, undefined])
  })
})

describe('a light of a scene', () => {
  it('needs a place, and something to shine at when it has a direction', () => {
    expect(SceneLightSchema.safeParse({ id: 'a', kind: 'ambient' }).success).toBe(true)
    expect(SceneLightSchema.safeParse({ id: 'a', kind: 'lamp' }).success).toBe(false)
    expect(SceneLightSchema.safeParse({ id: 'a', kind: 'spot', position: [0, 2, 0] }).success).toBe(false)
    expect(SceneLightSchema.safeParse({ id: 'a', kind: 'spot', position: [0, 2, 0], target: [0, 0, 0] }).success).toBe(true)
  })
})
