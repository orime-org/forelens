import { z } from 'zod'

// The rules the physics check reports by (design 6.3).
export const PHYSICS_RULES = ['speed', 'acceleration', 'untouched', 'state-actor', 'state-duration', 'state-reach', 'overlap', 'support'] as const
export type PhysicsRule = (typeof PHYSICS_RULES)[number]

// A story reason that keeps something the world's rules would report.
export const WaiverSchema = z.object({
  id: z.string().min(1),
  rule: z.enum(PHYSICS_RULES),
  entityId: z.string().min(1),
  startFrame: z.number().int().nonnegative(),
  endFrame: z.number().int().nonnegative(),
  reason: z.string().trim().min(1),
})
export type Waiver = z.infer<typeof WaiverSchema>
