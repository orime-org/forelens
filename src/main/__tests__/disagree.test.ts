import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BreakdownSchema } from '../../shared/workspace/breakdown.js'
import { DIRECTOR } from '../../shared/review.js'
import { disagreeTool } from '../disagree.js'
import { askBeforeNext, lookAt, looksAt, reviewsOf, wrongWith, type Look } from '../film-review.js'
import type { Judge } from '../judging.js'
import type { AsActor } from '../look-at-made.js'
import { planOf } from '../plan.js'
import type { Studio } from '../studio.js'

let root: string
beforeEach(() => void (root = mkdtempSync(join(tmpdir(), 'disagree-'))))
afterEach(() => rmSync(root, { recursive: true }))

const studio = { text: (key: string, values?: object) => `${key} ${JSON.stringify(values ?? {})}` } as unknown as Studio
const look = (file: string, more: Partial<Look> = {}): Look => ({
  subject: 'image Mei',
  cast: true,
  title: 'Mei',
  prompt: 'Mei at the door',
  files: [file],
  pictures: [file],
  heard: null,
  given: [],
  plan: planOf(BreakdownSchema.parse({ style: 'ink', scenes: [{ title: 'One', shots: [] }] })),
  shots: [],
  causes: [],
  ...more,
})
const HEARS = 'Something was made for a film. Others judged it'
// Finds every question that `bad` names wrong, and lets a reason hold or not as `holds` says.
const told: string[] = []
const judge =
  (bad: Record<string, string>, holds = false, weight = 'severe'): Judge =>
  async (instructions, message, { take }) => {
    told.push(message)
    if (instructions.startsWith(HEARS)) {
      take({
        verdicts: [...message.matchAll(/^(\d+)\. \[/gm)].map(([, n]) => ({ n: Number(n), found: 'I looked at the door', holds, ...(holds ? {} : { weight }) })),
      })
      return
    }
    if (instructions.startsWith('You judge whether faults')) return
    take({
      verdicts: [...message.matchAll(/^(\d+)\. (.*)$/gm)].map(([, n, text]) => {
        const fault = Object.entries(bad).find(([about]) => text!.startsWith(about))?.[1]
        return fault
          ? { n: Number(n), found: 'seen', holds: false, weight: 'severe', noticed: fault, mend: 'mend it' }
          : { n: Number(n), found: 'well', holds: true }
      }),
    })
  }
beforeEach(() => void told.splice(0))
const answer = async (by: Judge, points: { fault: string; why: string }[], file = '1.png', asActor?: AsActor): Promise<string> =>
  (await disagreeTool(root, studio, by, asActor).run({ file, points }, new AbortController().signal)).text
const LAMP = { Light: 'The lamp is out.' }
const why = 'It is day, and the script has the lamp out'

it('takes a fault back when somebody new finds that the reason holds, and tells those who judge the next try', async () => {
  await lookAt(root, look('1.png'), judge(LAMP))
  expect(wrongWith(root, '1.png')).toContain('The lamp is out.')
  const said = await answer(judge({}, true), [{ fault: 'The lamp is out.', why }])
  expect(said).toContain('No fault: The lamp is out.')
  expect(told.at(-1)).toMatch(/Mei at the door.*1\. \[severe\] The lamp is out\. mend it\n {3}The reason: It is day/s)
  expect(wrongWith(root, '1.png', true)).toBeNull()
  expect(reviewsOf(root)).toMatchObject([{ left: [], rounds: 0, settled: [{ why }] }])
  await lookAt(root, look('2.png'), judge({}))
  expect(told.at(-1)).toContain(`The reason: ${why}`)
  expect(reviewsOf(root)).toMatchObject([{ settled: [{ why }] }])
})
it('leaves a fault that stands, and never makes it heavier', async () => {
  await lookAt(root, look('1.png'), judge({ ...LAMP, Looks: 'Her coat is another.' }))
  expect(await answer(judge({}), [{ fault: 'The lamp is out.', why }])).toContain('Still to be mended')
  expect(wrongWith(root, '1.png')).toMatch(/lamp(.|\n)*coat|coat(.|\n)*lamp/)
  // Lighter than it was said: it goes on, and the user sees it.
  await answer(judge({}, false, 'major'), [{ fault: 'Her coat is another.', why: 'It is the coat of the second scene' }])
  expect(wrongWith(root, '1.png')).not.toContain('coat')
  expect(wrongWith(root, '1.png', true)).toContain('lamp')
  expect(
    reviewsOf(root)[0]!
      .left.map((x) => [x.weight, !!x.disputed])
      .sort(),
  ).toEqual([
    ['major', true],
    ['severe', true],
  ])
})
it('goes to the director when it is brought a second time, and to the user when they give no other way', async () => {
  await lookAt(root, look('1.png'), judge(LAMP))
  await answer(judge({}), [{ fault: 'The lamp is out.', why }])
  const user = vi.fn(async () => ({ goOn: true, said: '' }))
  const director = vi.fn(async (): Promise<{ way?: string; advice: string }> => ({ way: 'film it at noon', advice: 'try' }))
  const asks = Object.assign(judge({}), { user, director })
  const judged = told.length
  expect(await answer(asks, [{ fault: 'The lamp is out.', why: 'It is day' }])).toContain('"film it at noon"')
  expect(told).toHaveLength(judged)
  expect(director).toHaveBeenCalledWith(
    expect.objectContaining({ left: [expect.objectContaining({ mend: expect.stringContaining('It is day') })] }),
    expect.anything(),
  )
  expect(user).not.toHaveBeenCalled()
  // The other way is tried at once.
  expect(await askBeforeNext(root, 'image Mei', asks)).toBeNull()

  await lookAt(root, look('2.png', { subject: 'image Tom' }), judge(LAMP))
  await answer(judge({}), [{ fault: 'The lamp is out.', why }], '2.png')
  director.mockResolvedValue({ advice: 'keep it' })
  expect(await answer(asks, [{ fault: 'The lamp is out.', why }], '2.png')).toContain('takes it as it is')
  expect(user).toHaveBeenCalledWith(expect.objectContaining({ advice: 'keep it' }), expect.anything())
  expect(wrongWith(root, '2.png', true)).toBeNull()
})
it('has the director look at a clip of a scene once nothing severe is left of it', async () => {
  await lookAt(
    root,
    look('a.mp4', { subject: 'video one', cast: false, shots: ['Shot 1 of the clip, 0-5 s.'] }),
    judge({ 'Shot 1 of the clip, 0-5 s. Light': 'The lamp is out.' }),
  )
  const looked: string[] = []
  const asActor: AsActor = async (name, _, run) => {
    looked.push(name)
    return run(judge({}))
  }
  await answer(judge({}), [{ fault: 'The lamp is out.', why }], 'a.mp4', asActor)
  expect(looked).toEqual([])
  const user = async (): Promise<{ goOn: boolean; said: string }> => ({ goOn: true, said: '' })
  await answer(Object.assign(judge({}), { user }), [{ fault: 'The lamp is out.', why }], 'a.mp4', asActor)
  expect(looked).toEqual([DIRECTOR])
  expect(looksAt(root, 'a.mp4').map(({ l }) => l.by)).toContain(DIRECTOR)
})
it('says which faults there are when it is given another, and changes nothing', async () => {
  await lookAt(root, look('1.png'), judge(LAMP))
  await expect(answer(judge({}, true), [{ fault: 'The door is red', why }])).rejects.toThrow('- The lamp is out. mend it')
  await expect(answer(judge({}, true), [{ fault: 'The lamp is out.', why }], '9.png')).rejects.toThrow('Nothing that has to be mended')
  expect(wrongWith(root, '1.png')).toContain('The lamp is out.')
})
