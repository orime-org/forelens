import type { Studio } from './studio.js'
import { MeasuredSchema, unevenIn, type Measured } from '../shared/uneven.js'

const said = (seconds: number[]): string => seconds.map((s) => s.toFixed(2)).join(', ')
// The same for whoever judges it, held against the seconds the white model cuts at.
export function measuredWords(frames: Measured, planned: number[] | null): string {
  const { cuts, flashes, still } = unevenIn(frames)
  const near = (all: number[], s: number): boolean => all.some((x) => Math.abs(x - s) <= 0.3)
  const more = planned ? cuts.filter((s) => !near(planned, s)) : []
  const none = planned ? planned.filter((s) => !near(cuts, s)) : []
  return [
    `Measured by the program, not guessed from pictures: ${cuts.length > 0 ? `it cuts at ${said(cuts)} s` : 'it has no cut'}${planned ? `, the white model ${planned.length > 0 ? `at ${said(planned)} s` : 'has none'}` : ''}.`,
    more.length > 0 && `Nothing asked for a cut at ${said(more)} s: look at what jumps there.`,
    none.length > 0 && `None was found near ${said(none)} s; between two pictures much alike one is not measured, so look whether the shot changes there.`,
    flashes.length > 0 && `Another picture flashes up for a moment at ${said(flashes)} s.`,
    still.length > 0 && `Nothing at all moves, as if it had stopped, from ${still.map(([a, b]) => `${a.toFixed(2)} to ${b.toFixed(2)}`).join(' s, from ')} s.`,
  ]
    .filter(Boolean)
    .join(' ')
}

// None when the window cannot read the file: whoever looks at it then has the pictures alone.
export const measuredIn = (root: string, studio: Studio, file: string, planned: number[] | null): Promise<string[]> =>
  studio.window({ kind: 'measureFrames', root, file }).then(
    (bytes) => [measuredWords(MeasuredSchema.parse(JSON.parse(Buffer.from(bytes).toString())), planned)],
    () => [],
  )
