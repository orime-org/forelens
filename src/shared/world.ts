import { z } from 'zod'

const speed = z.number().positive()
// How fast movers go when only a destination and a pace are written (design 5.4). A prefab's own speeds come first.
export const SpeedsSchema = z.object({
  // Cruise speeds by pace in metres per second, the first being each mover's default.
  paces: z.object({
    person: z.object({ normal: speed, slow: speed, brisk: speed, jog: speed, run: speed, sprint: speed }),
    quadruped: z.object({ walk: speed, trot: speed, gallop: speed }),
    bird: z.object({ cruise: speed, hop: speed }),
    vehicle: z.object({ normal: speed }),
    object: z.object({ normal: speed }),
  }),
  // Degrees per second: the fastest moment of a person's or an animal's turn on the spot, and a door's average swing.
  turnSpeed: speed,
  swingSpeed: speed,
  // Seconds from rest to the default pace and from it to rest.
  startSeconds: speed,
  stopSeconds: speed,
})
export type Speeds = z.infer<typeof SpeedsSchema>

export const DEFAULT_SPEEDS: Speeds = {
  paces: {
    person: { normal: 1.35, slow: 1.0, brisk: 1.8, jog: 2.5, run: 4.5, sprint: 7 },
    quadruped: { walk: 1.3, trot: 2.0, gallop: 8 },
    bird: { cruise: 12.5, hop: 2 },
    vehicle: { normal: 8.3 },
    object: { normal: 0.35 },
  },
  turnSpeed: 67,
  swingSpeed: 36,
  startSeconds: 0.5,
  stopSeconds: 1.1,
}

// The physical rules a project plays by (design 6.1). Gravity is metres per second squared: positive pulls down,
// negative pulls up, 0 is none.
export const WorldSchema = z.object({
  gravity: z.number(),
  // Limits for people, in metres per second and metres per second squared; a prefab can set its own.
  maxSpeed: z.number().positive(),
  maxAcceleration: z.number().positive(),
  // Degrees per second at the fastest moment of a turn: 180 degree turns of healthy people peak at 221 to 289, a ballet
  // pirouette at about 370 as it pushes off.
  maxTurnSpeed: z.number().positive().default(400),
  // How far from a person's middle a hand reaches, in metres.
  reach: z.number().positive(),
  minStateChangeSeconds: z.number().nonnegative(),
  // How far, in metres, a body may float, sink or overlap before it counts.
  tolerance: z.number().positive(),
  speeds: SpeedsSchema.default(DEFAULT_SPEEDS),
})
export type World = z.infer<typeof WorldSchema>

export const REAL_WORLD: World = {
  gravity: 9.81,
  maxSpeed: 12.5,
  maxAcceleration: 6,
  maxTurnSpeed: 400,
  reach: 0.9,
  minStateChangeSeconds: 0.5,
  tolerance: 0.05,
  speeds: DEFAULT_SPEEDS,
}

export const PRESET_GRAVITY = { real: 9.81, low: 1.62, zero: 0, reversed: -9.81 } as const
export type WorldPreset = keyof typeof PRESET_GRAVITY | 'custom'

export const presetOf = (gravity: number): WorldPreset =>
  (Object.keys(PRESET_GRAVITY) as (keyof typeof PRESET_GRAVITY)[]).find((p) => PRESET_GRAVITY[p] === gravity) ?? 'custom'
