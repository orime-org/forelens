import { z } from 'zod'
import { LOOKS } from './look.js'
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
  // Props: what the preview draws it as; left out, its prefab's name says it (look.ts).
  look: z.enum(LOOKS).optional(),
  // Props one can see through, such as a glass door: what is behind is seen in the pictures.
  glass: z.boolean().optional(),
  // Props: where its wheels, runners or dragged ends touch the ground, [right, forward] of its middle in metres, for the
  // lines they leave in snow, mud and sand. Left out, a bicycle and a car have theirs and anything else leaves none.
  wheels: z.array(z.tuple([z.number(), z.number()])).optional(),
  // Props held up by the building, such as a door or a hanging lamp: nothing has to carry them.
  fixed: z.boolean().optional(),
  // How it moves when it goes along a path: a person, a four-legged animal, a bird, a vehicle or an object pushed or
  // turned (a door). Left out, characters are people (a box-bodied one four-legged) and props objects.
  mover: z.enum(['person', 'quadruped', 'bird', 'vehicle', 'object']).optional(),
  // Its own speeds for paces, in metres per second, in place of or beside the mover's (timing.ts).
  paces: z.record(z.string(), z.number().positive()).optional(),
  // Degrees per second when it turns to a facing, e.g. a door swinging open.
  turnSpeed: z.number().positive().optional(),
  // Seconds a clip takes when none is written, e.g. sitting down.
  clipSeconds: z.record(z.string(), z.number().positive()).optional(),
  // Seconds a change of state takes when none is written.
  stateSeconds: z.number().positive().optional(),
})
export type Shape = z.infer<typeof ShapeSchema>
export type Shapes = Record<string, Shape>
