import { z } from 'zod'
import { vec3 } from './operations.js'

// A point another entity can be attached to; what is attached takes the point's position and facing.
export const AttachPointSchema = z.object({ position: vec3, rotationDeg: vec3.default([0, 0, 0]) })
export type AttachPoint = z.infer<typeof AttachPointSchema>

// White-model shape of a prefab: real size in metres and attach points in its local frame (design 6.2).
export const ShapeSchema = z.object({
  size: vec3,
  attachPoints: z.record(z.string(), AttachPointSchema),
  // Props: the size of a state where it differs from `size`, e.g. a folded letter is half as wide as an open one.
  stateSizes: z.record(z.string(), vec3).optional(),
  // Characters: a pillar and cone, or a box for creatures much larger than a person (product doc 1.7).
  body: z.enum(['pillar', 'box']).optional(),
  // Characters: body height while a clip is the one last started, e.g. a seated clip lowers the pillar.
  clipHeights: z.record(z.string(), z.number().positive()).optional(),
  // Characters: the slowest and fastest metres per second a clip looks right at, e.g. a walk.
  clipSpeeds: z.record(z.string(), z.tuple([z.number().nonnegative(), z.number().positive()])).optional(),
  // Characters: limits of their own in place of the project's, e.g. a creature faster than a person.
  limits: z.object({ maxSpeed: z.number().positive(), maxAcceleration: z.number().positive(), reach: z.number().positive() }).partial().optional(),
  // Props held up by the building, such as a door or a hanging lamp: nothing has to carry them.
  fixed: z.boolean().optional(),
})
export type Shape = z.infer<typeof ShapeSchema>
export type Shapes = Record<string, Shape>
