import { z } from 'zod'
import { REAL_WORLD, WorldSchema } from './world.js'

export const ProjectSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  fps: z.number().int().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  // A project written before worlds were stored plays in the real one.
  world: WorldSchema.default(REAL_WORLD),
})

export type Project = z.infer<typeof ProjectSchema>
