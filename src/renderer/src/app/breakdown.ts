import { z } from 'zod'
import { ASPECTS } from '../../../shared/picture.js'
import { ActingSchema, ScriptFormatSchema } from '../../../shared/workspace/records.js'

// What the director sends back after reading the user's material: the scenes with their shots and script, and the
// people, places and props the film needs. It comes as a fenced block at the end of a reply.
const Item = z.object({ name: z.string().min(1), description: z.string().default('') })
export const BreakdownSchema = z.object({
  // The file the film is made from; can come alone, before there are any scenes.
  original: z.string().optional().catch(undefined),
  format: ScriptFormatSchema.optional().catch(undefined),
  // The film's plan the user agreed on; what a reply leaves out stays as it was.
  style: z.string().optional(),
  aspect: z.enum(ASPECTS).optional().catch(undefined),
  music: z.string().optional(),
  scenes: z
    .array(
      z.object({
        title: z.string().min(1),
        summary: z.string().default(''),
        place: z.string().default(''),
        light: z.string().optional(),
        music: z.string().optional(),
        shots: z.array(z.object({ title: z.string().min(1), description: z.string().default(''), acting: z.array(ActingSchema.omit({ shot: true })).optional().catch(undefined) })).default([]),
        script: z.array(z.object({ type: z.enum(['sceneHeading', 'action', 'character', 'dialogue']), text: z.string() })).default([]),
      }),
    )
    .default([]),
  characters: z.array(Item).default([]),
  places: z.array(Item).default([]),
  props: z.array(Item).default([]),
  missing: z.array(z.string()).default([]),
})
export type Breakdown = z.infer<typeof BreakdownSchema>

export const BREAKDOWN_FENCE = 'forelens-breakdown'
const BLOCK = new RegExp('```' + BREAKDOWN_FENCE + '\\s*([\\s\\S]*?)```')

// The reply as the user reads it, and the breakdown in it if there is a well-formed one.
export function splitReply(text: string): { text: string; breakdown: Breakdown | null } {
  const match = BLOCK.exec(text)
  if (!match) return { text, breakdown: null }
  const shown = text.replace(match[0], '').trim()
  try {
    const parsed = BreakdownSchema.safeParse(JSON.parse(match[1]!))
    return { text: shown, breakdown: parsed.success ? parsed.data : null }
  } catch {
    return { text: shown, breakdown: null }
  }
}
