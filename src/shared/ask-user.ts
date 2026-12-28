import { z } from 'zod'

const line = (max: number): z.ZodString => z.string().trim().min(1).max(max)
// The card of questions an agent puts to the user, after the ask_user tool in breatic.
export const AskUserSchema = z.object({
  questions: z
    .array(
      z.object({
        header: line(12),
        question: line(200),
        detail: line(12_000)
          .optional()
          .describe('Longer Markdown shown under the question, when the user has to read something to answer, such as a plan to agree on'),
        multiSelect: z.boolean().default(false),
        options: z
          .array(
            z.object({
              label: line(60),
              description: line(120).optional(),
              style: line(40).optional().describe('Id of a built-in style (styles.md of the art-direction skill): its picture stands on the option'),
              picture: line(400)
                .optional()
                .describe(
                  'A picture in the project folder that shows this answer: a still, a picture or a page photographed. It stands on the option, and the user can open it large',
                ),
            }),
          )
          .max(5)
          .default([]),
      }),
    )
    .min(1)
    .max(4),
})
// `renewed`: a card of ForeLens's own, put to the user anew whenever it is needed again, so it falls away once nobody
// waits for its answer.
export const CardSchema = AskUserSchema.extend({ renewed: z.literal(true).optional() })
export type AskUser = z.infer<typeof CardSchema>
export const AnswerSchema = z.array(
  z.object({ index: z.number().int().min(0).max(3), selected: z.array(z.string()).max(5), other: z.string().trim().min(1).max(500).optional() }),
)
export type Answer = z.infer<typeof AnswerSchema>
