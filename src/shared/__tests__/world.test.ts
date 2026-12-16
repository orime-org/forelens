import { describe, expect, it } from 'vitest'
import { ProjectSchema } from '../project-schema.js'
import { presetOf, PRESET_GRAVITY, REAL_WORLD, WorldSchema } from '../world.js'

const old = { id: 'p', title: 'Film', fps: 24, width: 1920, height: 1080 }

describe('the world a project plays in', () => {
  it('is the real one for a project written before worlds were stored', () => {
    expect(ProjectSchema.parse(old).world).toEqual(REAL_WORLD)
    expect(REAL_WORLD.gravity).toBe(9.81)
  })

  it('names the preset its gravity matches, and any other gravity is custom', () => {
    for (const [preset, gravity] of Object.entries(PRESET_GRAVITY)) expect(presetOf(gravity)).toBe(preset)
    expect(presetOf(3)).toBe('custom')
  })

  it.each([['maxSpeed', 0], ['maxAcceleration', -1], ['reach', 0], ['minStateChangeSeconds', -0.1], ['tolerance', 0], ['gravity', Infinity]])('refuses %s = %s', (key, value) => {
    expect(WorldSchema.safeParse({ ...REAL_WORLD, [key]: value }).success).toBe(false)
  })
})
