import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { askedOnce, committedUsd, hasToAsk, saidYesToSpending, whileSending } from '../allowance.js'
import { saveAskEvery } from '../chat-log.js'
import { estimateUsd } from '../film-tools.js'
import { setWaiting, type GatewayModel } from '../gateway.js'
import { recordSpending } from '../spending.js'

let root = ''
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'allowance-'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))
const spent = (id: string, costUsd: number): void => recordSpending(root, { kind: 'generation', id, at: id, agentId: 'filming', title: id, costUsd, failed: false })

it('asks once the amount is passed, and a yes is good for as much again', () => {
  expect(hasToAsk(root, 19)).toBe(false)
  spent('1', 18)
  expect(hasToAsk(root, 1)).toBe(false)
  expect(hasToAsk(root, 3)).toBe(true)
  saidYesToSpending(root)
  spent('2', 3)
  expect(hasToAsk(root, 16)).toBe(false)
  expect(hasToAsk(root, 18)).toBe(true)
})

it('asks for a price nobody knows, and never when the user wants no question', () => {
  expect(hasToAsk(root, null)).toBe(true)
  saveAskEvery(root, null)
  expect(hasToAsk(root, null)).toBe(false)
  expect(hasToAsk(root, 500)).toBe(false)
})

it('counts what is on its way, so that several at once do not pass the amount unasked', async () => {
  let there = (): void => {}
  const sent = whileSending('a', root, 'Clip', 15, () => new Promise<void>((done) => (there = done)))
  expect(committedUsd(root)).toBe(15)
  expect(hasToAsk(root, 6)).toBe(true)
  there()
  await sent
  expect(committedUsd(root)).toBe(0)
})

it('takes a clip whose length nobody knows for the longest there is, and a price without a unit for unknown', () => {
  const model = (pricing: object): GatewayModel => ({ id: 'm', pricing }) as unknown as GatewayModel
  expect(estimateUsd(model({ unit: 'per_second', price: '0.1' }), {}, 0)).toBeCloseTo(3)
  expect(estimateUsd(model({ unit: 'per_second', price: '0.1' }), {}, 5)).toBeCloseTo(0.5)
  expect(estimateUsd(model({}), {}, 5)).toBeNull()
})

it('pays once for what is asked for again while it is judged, sent or made', async () => {
  let end = (): void => {}
  const slow = (): Promise<void> => new Promise((done) => (end = done))
  const judged = askedOnce(root, 'Clip', slow)
  await expect(askedOnce(root, 'Clip', slow)).rejects.toThrow('already being judged or made')
  await askedOnce(root, 'Another', async () => {})
  end()
  await judged
  const sent = whileSending('b', root, 'Clip', 1, slow)
  await expect(askedOnce(root, 'Clip', slow)).rejects.toThrow('already')
  end()
  await sent
  const task = { id: 't', title: 'Clip', model: 'm', agentId: 'filming', job: 'j' }
  setWaiting(root, task, true)
  await expect(askedOnce(root, 'Clip', slow)).rejects.toThrow('already')
  setWaiting(root, task, false)
  await askedOnce(root, 'Clip', async () => {})
})
