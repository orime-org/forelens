import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { appendChat } from '../chat-log.js'
import type { Judge } from '../judging.js'
import { forgetPoint, lastPointedOut, pointsOf, readWhatWasSaid, wantedInWhite, wantedOfFilm } from '../pointed-out.js'

let root: string
let told: string[]
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'pointed-out-'))
  told = []
})
afterEach(() => rmSync(root, { recursive: true }))

const say = (id: string, text: string, taskId?: string): void =>
  appendChat(root, { id, agentId: 'director', from: 'user', text, attachments: [], ...(taskId ? { taskId } : {}), at: `2027-01-01T00:00:0${id}.000Z` })
// Puts what names a bag on the list, and takes the first entry off for what says so.
const reader: Judge = async (_instructions, message, { take }) => {
  told.push(message)
  await Promise.resolve()
  take({
    verdicts: [...message.matchAll(/^(\d+)\. (.*)$/gm)].map(([, n, text]) => ({
      n: Number(n),
      holds: !text!.includes('bag'),
      ...(text!.includes('bag') ? { mend: text } : {}),
      ...(text!.includes('after all') ? { over: [/\[(.+?)\]/.exec(message)![1]] } : {}),
    })),
  })
}

it('puts what the user says of the film on the list, once, and leaves out the rest', async () => {
  say('1', 'How far is it?')
  say('2', 'The bag hangs in the air')
  await Promise.all([readWhatWasSaid(root, reader), readWhatWasSaid(root, reader)])
  expect(pointsOf(root)).toEqual([{ id: '2', at: '2027-01-01T00:00:02.000Z', must: 'The bag hangs in the air' }])
  expect(told).toHaveLength(1)
  say('3', 'It may hang there after all')
  expect(await wantedOfFilm(root, reader)).toEqual([])
  expect(told[1]).not.toContain('How far is it?')
})

it('leaves what nobody could read for the next time, and what the user took off stays off', async () => {
  say('1', 'The bag hangs in the air')
  expect(await wantedOfFilm(root, () => Promise.reject(new Error('no agent')))).toEqual([])
  expect(existsSync(join(root, '.forelens/pointed-out.json'))).toBe(false)
  expect(await wantedOfFilm(root, reader)).toEqual(['Said in a chat: The bag hangs in the air'])
  forgetPoint(root, '1')
  expect(await wantedOfFilm(root, reader)).toEqual([])
  expect(wantedInWhite([])).toEqual([])
})

it('asks for a note on a clip as it is and does not read it a second time', async () => {
  mkdirSync(join(root, '.forelens'), { recursive: true })
  writeFileSync(
    join(root, '.forelens/records.json'),
    JSON.stringify({ annotations: [{ id: 'a', on: { kind: 'file', path: 'generated/one.mp4', at: 1 }, text: 'The bag floats', taskId: 't' }] }),
  )
  say('1', 'The bag floats', 't')
  expect(await wantedOfFilm(root, reader)).toEqual(['generated/one.mp4: The bag floats'])
  expect(told).toEqual([])
  say('2', 'How far is it?')
  expect(lastPointedOut(root)).toBe(Date.parse('2027-01-01T00:00:01.000Z'))
})
