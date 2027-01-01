import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AskUser } from '../../shared/ask-user.js'
import type { Software } from '../../shared/settings.js'
import { ComputerUse } from '../computer-use.js'
import type { ToolAnswer } from '../agent-tools.js'

let root: string
let log: string
let always: Software[]
let asked: string[]
let permits: object[]
let computer: ComputerUse
const answering =
  (...labels: string[]) =>
  async (card: AskUser) => {
    asked.push(card.questions[0]!.question)
    return [{ index: 0, selected: [labels.shift() ?? 'nothing'] }]
  }
const YES = 'agent.permission.once'
type Use = (does: string, args?: object, software?: string, signal?: AbortSignal) => Promise<ToolAnswer>
const turn = (ask = answering(YES)): Use => {
  const use = computer.tools(root, 'Director', ask).find((t) => t.name === 'use_computer')!
  return (does, args = {}, software = 'Editor', signal = new AbortController().signal) =>
    use.run({ software, why: 'Lay the shots on the timeline', function: does, arguments: args }, signal)
}
const done = (): string[] => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []).filter((l) => l !== 'serve')

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'forelens-computer-'))
  log = join(root, 'log.txt')
  process.env['DRIVER_LOG'] = log
  process.env['DRIVER_GRANTS'] = join(root, 'grants.txt')
  writeFileSync(join(root, 'grants.txt'), 'yes')
  ;[always, asked, permits] = [[], [], []]
  computer = new ComputerUse({
    program: resolve(import.meta.dirname, '../../../e2e/fixtures/driver.mjs'),
    dir: root,
    always: () => always,
    setAlways: (software) => void (always = software),
    permit: (missing) => void permits.push(missing),
    text: (key, values) => [key, ...Object.values(values ?? {})].join(' '),
  })
})
afterEach(() => computer.close())

describe.skipIf(process.platform === 'win32')('other software operated by the crew', () => {
  it('is not offered where there is no driver', () => {
    expect(
      new ComputerUse({ program: null, dir: root, always: () => [], setAlways: () => undefined, permit: () => undefined, text: String }).tools(
        root,
        'x',
        answering(),
      ),
    ).toEqual([])
  })

  it('lists what can be operated and how, without what is never operated', async () => {
    const look = computer.tools(root, 'Director', answering())[0]!
    const { text } = await look.run({}, new AbortController().signal)
    expect(text).toContain('- Editor\n- Letters\n')
    expect(text).not.toContain('Terminal')
    expect(text).toContain('- click: Does click.')
    expect(text).not.toContain('get_desktop_state')
    expect((await look.run({ functions: ['click'] }, new AbortController().signal)).text).toMatch(/"pid"(?!.*"scope")/)
    expect(asked).toEqual([])
  })

  it('asks for each piece of software once in a turn, and again in the next', async () => {
    const use = turn(answering(YES, YES))
    expect((await use('click', { pid: 11, window_id: 111 })).error).toBeUndefined()
    await use('click', { pid: 11 })
    await use('click', { pid: 22 }, 'letters')
    expect(asked).toEqual(['computer.ask Director Editor', 'computer.ask Director Letters'])
    expect(done()[0]).toBe('click {"pid":11,"window_id":111,"session":"Director · Editor"}')
    await turn()('click', { pid: 11 })
    expect(asked).toHaveLength(3)
  })

  it('does not ask again once it is allowed for good, until the user takes it back', async () => {
    await turn(answering('outside.always'))('click', { pid: 11 })
    expect(always).toEqual([{ id: 'org.example.editor', name: 'Editor' }])
    await turn()('click', { pid: 11 })
    expect(asked).toHaveLength(1)
    computer.askAgain('org.example.editor')
    await turn()('click', { pid: 11 })
    expect(asked).toHaveLength(2)
  })

  it('does nothing the user does not allow', async () => {
    expect(await turn(answering('agent.permission.no'))('click', { pid: 11 })).toEqual({ text: 'The user does not allow it.', error: true })
    expect(done()).toEqual([])
  })

  it.each([
    ['the process of other software', 'click', { pid: 22 }, 'is not Editor'],
    ['a window of other software', 'click', { pid: 11, window_id: 222 }, 'is not one of Editor'],
    ['other software in a step', 'run_steps', { pid: 11, steps: [{ tool: 'click', args: { pid: 22 } }] }, 'is not Editor'],
    ['the whole screen', 'click', { pid: 11, scope: 'desktop' }, 'scope'],
    ['the whole screen in a step', 'run_steps', { pid: 11, steps: [{ click: { target: { kind: 'desktop' } } }] }, 'target'],
    ['a file anywhere', 'run_steps', { pid: 11, steps: [], observe: { screenshot_out_file: '/tmp/a' } }, 'screenshot_out_file'],
    ['other software to open', 'launch_app', { bundle_id: 'org.example.letters' }, 'bundle_id'],
    ['a file outside the project', 'launch_app', { urls: ['../secret.txt'] }, 'neither a file of this project'],
    ['no process', 'click', { x: 1, y: 1 }, 'Give the pid'],
  ])('does not let an allowance reach %s', async (_what, does, args, why) => {
    const { text, error } = await turn()(does, args)
    expect(error).toBe(true)
    expect(text).toContain(why)
    expect(done()).toEqual([])
  })

  it('does not operate what could lead around the limits', async () => {
    expect((await turn()('launch_app', {}, 'Terminal')).text).toContain('ForeLens does not operate it')
    expect((await turn()('launch_app', {}, 'com.apple.Terminal')).error).toBe(true)
    expect(asked).toEqual([])
  })

  it('keeps the newest picture of a window for the agent, and none once it is closed', async () => {
    const { text } = await turn()('get_window_state', { pid: 11, window_id: 111 })
    const file = join(root, /\.forelens\/screens\/\S+\.png/.exec(text)![0])
    expect(readFileSync(file).subarray(1, 4).toString()).toBe('PNG')
    computer.close()
    expect(existsSync(file)).toBe(false)
  })

  it('guides the user through what macOS wants, and looks anew', async () => {
    writeFileSync(join(root, 'grants.txt'), 'no')
    const ask = async (card: AskUser) => {
      const permit = card.questions[0]!.question === 'computer.permit'
      if (permit) writeFileSync(join(root, 'grants.txt'), 'yes')
      return answering(permit ? 'computer.permit.done' : YES)(card)
    }
    expect((await turn(ask)('click', { pid: 11 })).error).toBeUndefined()
    expect(permits).toEqual([{ accessibility: true, screen: true }])
    expect(asked).toEqual(['computer.permit', 'computer.ask Director Editor'])
  })

  it('is ended at once by the user’s stop, and goes on for others', async () => {
    const use = turn()
    await use('click', { pid: 11 })
    const stop = new AbortController()
    const dragging = use('drag', { pid: 11 }, 'Editor', stop.signal)
    await expect.poll(() => done().some((l) => l.startsWith('drag'))).toBe(true)
    stop.abort()
    expect((await dragging).error).toBe(true)
    await expect.poll(done).toContain('ended')
    expect((await use('click', { pid: 11 })).error).toBeUndefined()
  })
})
