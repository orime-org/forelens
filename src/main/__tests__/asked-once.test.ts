import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { askedOnce, whileSending } from '../asked-once.js'
import { setWaiting } from '../gateway.js'

let root = ''
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'asked-once-'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

it('pays once for what is asked for again while it is judged, sent or made', async () => {
  let end = (): void => {}
  const slow = (): Promise<void> => new Promise((done) => (end = done))
  const judged = askedOnce(root, 'Clip', slow)
  await expect(askedOnce(root, 'Clip', slow)).rejects.toThrow('already being judged or made')
  await askedOnce(root, 'Another', async () => {})
  end()
  await judged
  const sent = whileSending('b', root, 'Clip', slow)
  await expect(askedOnce(root, 'Clip', slow)).rejects.toThrow('already')
  end()
  await sent
  const task = { id: 't', title: 'Clip', model: 'm', agentId: 'filming', job: 'j' }
  setWaiting(root, task, true)
  await expect(askedOnce(root, 'Clip', slow)).rejects.toThrow('already')
  setWaiting(root, task, false)
  await askedOnce(root, 'Clip', async () => {})
})
