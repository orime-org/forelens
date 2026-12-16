import { z } from 'zod'

// The physical rules a project plays by (design 6.1). Gravity is metres per second squared: positive pulls down,
// negative pulls up, 0 is none.
export const WorldSchema = z.object({
  gravity: z.number(),
  // Limits for people, in metres per second and metres per second squared; a prefab can set its own.
  maxSpeed: z.number().positive(),
  maxAcceleration: z.number().positive(),
  // How far from a person's middle a hand reaches, in metres.
  reach: z.number().positive(),
  minStateChangeSeconds: z.number().nonnegative(),
  // How far, in metres, a body may float, sink or overlap before it counts.
  tolerance: z.number().positive(),
})
export type World = z.infer<typeof WorldSchema>

export const REAL_WORLD: World = { gravity: 9.81, maxSpeed: 12.5, maxAcceleration: 6, reach: 0.9, minStateChangeSeconds: 0.5, tolerance: 0.05 }

export const PRESET_GRAVITY = { real: 9.81, low: 1.62, zero: 0, reversed: -9.81 } as const
export type WorldPreset = keyof typeof PRESET_GRAVITY | 'custom'

export const presetOf = (gravity: number): WorldPreset => (Object.keys(PRESET_GRAVITY) as (keyof typeof PRESET_GRAVITY)[]).find((p) => PRESET_GRAVITY[p] === gravity) ?? 'custom'
