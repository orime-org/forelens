import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, expect, it } from 'vitest'
import type { Step } from '../../shared/workspace/records.js'
import type { AgentEvent, AgentRun } from '../agent-run.js'
import { writeTable } from '../director-tools.js'
import type { Judge } from '../judging.js'
import { rowProblem, showingOld } from '../row-check.js'
import type { Studio } from '../studio.js'

const url = (file: string): string => `forelens-file://project/${file}`
let root: string
const asset = (id: string, name: string, file: string, more: object = {}): object => ({
  id,
  kind: 'reference',
  owner: null,
  label: name,
  name,
  url: url(file),
  media: 'image',
  source: 'generated',
  step: 'ready',
  trial: false,
  ...more,
})
const clip = (id: string, version: number, status: string): object => ({
  id,
  target: { kind: 'scene', sceneId: 'one' },
  mode: 'delivery',
  version,
  status,
  videoUrl: url(`generated/${id}.mp4`),
  costUsd: 0,
})
const records = (steps: Step[], clips: object[]): void =>
  writeFileSync(
    join(root, '.forelens/records.json'),
    JSON.stringify({
      scenes: [{ id: 'one', title: 'Riding off', set: { name: 'Street' } }],
      script: { sections: [] },
      agents: [],
      generations: clips,
      steps,
      assets: [
        asset('a', 'Door', 'generated/wood.png', { step: 'verifying' }),
        asset('b', 'Door', 'generated/steel.png', { base: true }),
        // Every clip stays ready in the library, also one that was replaced.
        { ...asset('v', 'Riding off', 'generated/old.mp4'), media: 'video', name: undefined },
        asset('c', 'Street', 'generated/street.png', { kind: 'location', base: true }),
      ],
    }),
  )

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'row-check-'))
  mkdirSync(join(root, '.forelens'))
  mkdirSync(join(root, 'generated'))
  for (const f of ['wood.png', 'steel.png', 'street.png', 'old.mp4', 'new.mp4', 'notes.html']) writeFileSync(join(root, 'generated', f), f)
  writeFileSync(
    join(root, '.forelens/made-by.jsonl'),
    [
      { file: 'generated/old.mp4', by: 'filming', from: ['generated/wood.png'] },
      { file: 'generated/new.mp4', by: 'filming', from: ['generated/steel.png'] },
    ]
      .map((x) => JSON.stringify(x))
      .join('\n'),
  )
})

const judging = (holds: (question: string) => boolean): { judge: Judge; asked: string[] } => {
  const asked: string[] = []
  const judge: Judge = (_, message, { take }) => {
    asked.push(message)
    take({
      verdicts: [...message.matchAll(/^(\d+)\. (.*)$/gm)].map(([, n, q]) =>
        holds(q!)
          ? { n: Number(n), found: 'there', holds: true }
          : { n: Number(n), found: 'x', holds: false, weight: 'severe', noticed: 'It is empty.', mend: 'Make it.' },
      ),
    })
    return Promise.resolve()
  }
  return { judge, asked }
}
const table = async (rows: object[], judge: Judge): Promise<{ text: string; error: boolean; events: AgentEvent[] }> => {
  const events: AgentEvent[] = []
  const run = { cwd: root, runId: 'r', projectId: 'p', text: (key: string, v?: object) => `${key} ${JSON.stringify(v)}` } as unknown as AgentRun
  const said = await writeTable(run, { rows }, ['Filming'], judge, new AbortController().signal, (e) => events.push(e))
  return { text: said.text, error: !!said.error, events }
}

it('calls a row done only once somebody who did not make it has passed it, and each row once', async () => {
  records([{ title: 'Script', state: 'done' }], [clip('new', 1, 'ready')])
  const { judge, asked } = judging((q) => !q.includes('Bell'))
  const rows = [
    { title: 'Script', state: 'done' },
    { title: 'Notes', state: 'done', files: ['./generated/notes.html'] },
    { title: 'Bell', state: 'done' },
    { title: 'Clip', state: 'todo' },
  ]
  const { text, events } = await table(rows, judge)
  expect(events[0]).toMatchObject({
    kind: 'steps',
    steps: [{ state: 'done' }, { state: 'checking', files: ['generated/notes.html'] }, { state: 'checking' }, { state: 'todo' }],
  })
  expect(events.filter((e) => e.kind === 'checked')).toEqual(
    expect.arrayContaining([
      { runId: 'r', kind: 'checked', projectId: 'p', title: 'Notes', holds: true },
      { runId: 'r', kind: 'checked', projectId: 'p', title: 'Bell', holds: false },
    ]),
  )
  expect(text).toContain('"Bell" is not done')
  // Notes once; Bell, and Bell again by somebody who doubts it.
  expect(asked).toHaveLength(3)
  records([{ title: 'Notes', state: 'done', files: ['generated/notes.html'], checked: true }], [clip('new', 1, 'ready')])
  const again = await table([rows[1]!, rows[3]!], judge)
  expect(asked).toHaveLength(3)
  expect(again.events[0]).toMatchObject({ steps: [{ state: 'done', checked: true }, { state: 'todo' }] })
})

it('has a clip that passed looked at again for what the user pointed out after that', async () => {
  const row: Step = { title: 'Clip', state: 'done', files: ['generated/new.mp4'] }
  const list = (at: string): void =>
    writeFileSync(join(root, '.forelens/pointed-out.json'), JSON.stringify({ read: [], points: [{ id: 'm', at, must: 'Two balls' }] }))
  mkdirSync(join(root, '.forelens/reviews'))
  writeFileSync(
    join(root, '.forelens/reviews/made-x.json'),
    JSON.stringify({ stage: 'sample', title: 'Clip', history: [], left: [], rounds: 0, verdicts: {}, seen: [], taken: [], files: row.files }),
  )
  const { judge, asked } = judging((q) => !q.includes('said of it so far'))
  list('2020-01-01T00:00:00.000Z')
  expect(await rowProblem(root, undefined, row, 'filming', judge)).toBeNull()
  expect(asked).toEqual([])
  list('2099-01-01T00:00:00.000Z')
  expect(await rowProblem(root, undefined, row, 'filming', judge)).toContain('Make it.')
  expect(asked[0]).toContain('Said in a chat: Two balls')
})

it('keeps a clip made from an exchanged picture on the table until the scene is seen with a new one', async () => {
  records([], [clip('old', 1, 'stale')])
  const { judge, asked } = judging(() => true)
  const first = await table([{ title: 'Whole film', state: 'todo' }], judge)
  const remake = { title: 'table.remake {"what":"Riding off","because":"Door"}', state: 'todo', remakes: 'generated/old.mp4' }
  expect(first.events[0]).toMatchObject({ steps: [remake, { title: 'Whole film' }] })
  // Left out, it is there all the same, and it cannot be called done before there is a new clip.
  records([remake as Step], [clip('old', 1, 'stale')])
  expect((await table([{ title: 'Whole film', state: 'todo' }], judge)).events[0]).toMatchObject({ steps: [remake, {}] })
  const early = await table(
    [
      { ...remake, state: 'done' },
      { title: 'Whole film', state: 'todo' },
    ],
    judge,
  )
  expect(early).toMatchObject({ error: true, events: [] })
  expect(early.text).toContain('still seen with generated/old.mp4')
  expect(asked).toHaveLength(0)
  records([remake as Step], [clip('old', 1, 'stale'), clip('new', 2, 'ready')])
  // The title alone is enough to know the row by.
  const { events } = await table(
    [
      { title: remake.title, state: 'done', files: ['generated/notes.html'] },
      { title: 'Whole film', state: 'todo' },
    ],
    judge,
  )
  expect(events[0]).toMatchObject({ steps: [{ state: 'checking', remakes: 'generated/old.mp4' }, {}] })
  expect(asked[0]).toContain('generated/old.mp4')
})

it('finds the pictures in use that show a thing as it was before it had a picture of its own', async () => {
  records([], [])
  const { judge } = judging(() => false)
  expect(await showingOld(root, 'Door', 'generated/steel.png', judge)).toEqual([
    { file: 'generated/street.png', name: 'Street', found: 'It is empty. Make it.' },
  ])
  expect(await showingOld(root, 'Street', 'generated/street.png', judge)).toEqual([])
})

it('looks at a row once while a table written meanwhile names it too, and gives it back when the look breaks off', async () => {
  records([], [clip('new', 1, 'ready')])
  let asked = 0
  let stop = (): void => undefined
  const judge: Judge = () => {
    asked += 1
    return new Promise((_, reject) => (stop = () => reject(new Error('stopped'))))
  }
  const rows = [
    { title: 'Notes', state: 'done', files: ['generated/notes.html'] },
    { title: 'Clip', state: 'todo' },
  ]
  const first = table(rows, judge)
  await expect.poll(() => asked).toBe(1)
  const second = await table(rows, judge)
  expect(second.events).toEqual([expect.objectContaining({ kind: 'steps', steps: [expect.objectContaining({ state: 'checking' }), rows[1]] })])
  stop()
  const { text, events } = await first
  expect(asked).toBe(1)
  expect(events.at(-1)).toMatchObject({ kind: 'checked', holds: false })
  expect(text).toContain('did not come to an end: stopped')
})

it('gives whoever looks at a sound what is heard in it', async () => {
  records([], [])
  mkdirSync(join(root, 'audio'))
  mkdirSync(join(root, '.forelens/heard'))
  writeFileSync(join(root, 'audio/mix.wav'), 'mix')
  writeFileSync(join(root, '.forelens/heard', `${createHash('sha256').update('mix').digest('hex').slice(0, 16)}.txt`), '0-2 s: steps in wet snow')
  const { judge, asked } = judging(() => true)
  const studio = { gatewayKey: () => 'key', text: (key: string) => key } as unknown as Studio
  expect(await rowProblem(root, studio, { title: 'Mix', state: 'done', files: ['audio/mix.wav'] }, 'filming', judge)).toBeNull()
  expect(asked[0]).toContain('- audio/mix.wav\n  What is heard in it:\n0-2 s: steps in wet snow')
})
