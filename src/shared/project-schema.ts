import { z } from 'zod'

export const ProjectSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  fps: z.number().int().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
})

export type Project = z.infer<typeof ProjectSchema>
