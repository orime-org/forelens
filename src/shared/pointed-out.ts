import { z } from 'zod'

// Something the user said in a chat that the film has to hold to, such as a bag that hangs in the air: looked for in
// everything made from then on, until they take it back. `must`: what has to be so, which the user reads too.
export const PointSchema = z.object({ id: z.string(), at: z.string(), must: z.string() })
export type Point = z.infer<typeof PointSchema>
