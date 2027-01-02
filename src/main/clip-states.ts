import { z } from 'zod'
import type { ClipState } from '../shared/review.js'
import { fileOf } from '../shared/workspace/pictures.js'
import { loadRecords } from './chat-log.js'
import { wrongWith } from './film-review.js'
import { beingJudged } from './gateway.js'

const GenerationsSchema = z.object({ generations: z.array(z.object({ videoUrl: z.string().nullable() })) })

// The finished clips of the scenes that somebody still looks at, or found something severe in.
export function clipStates(root: string): ClipState[] {
  const kept = GenerationsSchema.safeParse(loadRecords(root))
  if (!kept.success) return []
  const judging = beingJudged(root)
  const clips = [...new Set(kept.data.generations.flatMap((g) => (g.videoUrl?.startsWith('forelens-file:') ? [fileOf(g.videoUrl)] : [])))]
  return clips.flatMap((file) => {
    const state = judging.includes(file) ? 'judging' : wrongWith(root, file) ? 'wrong' : null
    return state ? [{ file: file.normalize(), state }] : []
  })
}
