import { z } from 'zod'

// The rules the physics check reports by (design 6.3).
export const PHYSICS_RULES = [
  'speed',
  'acceleration',
  'untouched',
  'state-actor',
  'state-duration',
  'state-reach',
  'overlap',
  'support',
  'facing',
  'distance',
] as const
export type PhysicsRule = (typeof PHYSICS_RULES)[number]

// A story reason that keeps something the world's rules would report.
export const WaiverSchema = z.object({
  id: z.string().min(1),
  rule: z.enum(PHYSICS_RULES),
  entityId: z.string().min(1),
  // The action the reason is about: its frames, worked out again after every change, take the place of the ones below.
  opId: z.string().min(1).optional(),
  startFrame: z.number().int().nonnegative(),
  endFrame: z.number().int().nonnegative(),
  reason: z.string().trim().min(1),
})
export type Waiver = z.infer<typeof WaiverSchema>

// What is wrong, finer than the rule: each has its own words, under physics.rule, physics.found, physics.limit and
// physics.fix.
export const PROBLEM_DETAILS = {
  tooFast: 'speed',
  clipPace: 'speed',
  turnsFast: 'speed',
  sudden: 'acceleration',
  speedsUp: 'untouched',
  spinsUp: 'untouched',
  jumps: 'untouched',
  takenFar: 'untouched',
  nobody: 'state-actor',
  noHands: 'state-actor',
  tooQuick: 'state-duration',
  outOfReach: 'state-reach',
  overlapsThing: 'overlap',
  overlapsRoom: 'overlap',
  throughThing: 'overlap',
  throughRoom: 'overlap',
  fromAside: 'overlap',
  floats: 'support',
  hangs: 'support',
  sinks: 'support',
  turnsRound: 'facing',
  walksAside: 'facing',
  tooClose: 'distance',
} as const satisfies Record<string, PhysicsRule>
export type ProblemDetail = keyof typeof PROBLEM_DETAILS

export interface PhysicsProblem {
  rule: PhysicsRule
  detail: ProblemDetail
  entityId: string
  // The other thing involved: what is overlapped, or who makes the change.
  otherId?: string
  // First and last frame the problem shows on.
  startFrame: number
  endFrame: number
  // The worst value found and what the world allows, in metres, seconds and degrees.
  measured?: number
  limit?: number
  // Set where the rule also has a lowest value, such as the pace of a walk.
  limitMin?: number
  clip?: string
  // The story reason that keeps it.
  waiver?: Waiver
}

export interface PhysicsReport {
  problems: PhysicsProblem[]
  // Reasons that no longer match anything.
  staleWaivers: Waiver[]
}
