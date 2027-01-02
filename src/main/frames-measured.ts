import type { Keep, Studio } from './studio.js'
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

// The same with a picture of every cut, the last one before it at the left and the first one after it at the right: also
// of one the white model has and the measure did not find, since two pictures much alike are not measured as a cut.
export async function cutsIn(root: string, studio: Studio, keep: Keep, name: string, file: string, planned: number[] | null): Promise<string[]> {
  let measured: Measured
  try {
    measured = MeasuredSchema.parse(JSON.parse(Buffer.from(await studio.window({ kind: 'measureFrames', root, file })).toString()))
  } catch {
    return []
  }
  const { cuts } = unevenIn(measured)
  const all = [...cuts, ...(planned ?? []).filter((s) => !cuts.some((x) => Math.abs(x - s) <= 0.3))].sort((a, b) => a - b)
  const last = measured.at(-1)?.at ?? 0
  const shown: string[] = []
  for (const s of all.filter((x) => x > 0.1 && x + 0.1 < last)) {
    const pictures = []
    for (const at of [s - 0.1, s + 0.1]) pictures.push(await studio.window({ kind: 'takeFrame', root, file, at }))
    shown.push(`${keep(`${name}-cut-${s.toFixed(2)}.jpg`, await studio.window({ kind: 'sheetOf', root, pictures }))} (${s.toFixed(2)} s)`)
  }
  return [measuredWords(measured, planned), ...(shown.length > 0 ? [`Each of its cuts, before at the left and after at the right: ${shown.join('; ')}`] : [])]
}

// A picture of each shot with everything in red that never changes in it. None of one too short to tell, or that the window
// cannot read. A clip may cut a little beside the white model, so a third of a second at both ends is left out.
export async function stillIn(root: string, studio: Studio, keep: Keep, name: string, file: string, shots: { from: number; to: number }[]): Promise<string[]> {
  const shown: string[] = []
  for (const [from, to] of shots.map((s) => [s.from + 0.3, s.to - 0.3] as const).filter(([a, b]) => b - a >= 1)) {
    const picture = await studio.window({ kind: 'stillParts', root, file, from, to }).catch(() => null)
    if (picture) shown.push(`${keep(`${name}-still-${from.toFixed(2)}.jpg`, picture)} (${from.toFixed(1)} to ${to.toFixed(1)} s)`)
  }
  return shown.length > 0
    ? [
        `Measured by the program: what is covered in red does not change at all for the whole time given. Walls, furniture and somebody who waits may well stand still. What cannot, rain on a window or in the air, running water, smoke, steam, fire, leaves in a wind, has stopped there, and that is major: ${shown.join('; ')}`,
      ]
    : []
}
