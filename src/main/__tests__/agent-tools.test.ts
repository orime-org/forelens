import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { afterEach, expect, it } from 'vitest'
import { TOOLS_BRIDGE, forgetRun, toolsAddress } from '../agent-tools.js'

afterEach(() => forgetRun('run'))

it('passes calls on over stdio, and tells a tool when the agent gives up on it', async () => {
  let abandoned: () => void
  const gaveUp = new Promise<void>((done) => (abandoned = done))
  const address = await toolsAddress('run', [
    { name: 'echo', description: '', inputSchema: {}, run: async (args) => ({ text: JSON.stringify(args) }) },
    {
      name: 'wait',
      description: '',
      inputSchema: {},
      run: (_args, signal) => new Promise((done) => signal.addEventListener('abort', () => (abandoned(), done({ text: '' })))),
    },
  ])
  const bridge = spawn(process.execPath, ['-e', TOOLS_BRIDGE], { env: { FORELENS_TOOLS: address }, stdio: ['pipe', 'pipe', 'inherit'] })
  const say = (message: object): void => void bridge.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
  const answers = createInterface({ input: bridge.stdout })[Symbol.asyncIterator]()
  try {
    say({ id: 1, method: 'tools/call', params: { name: 'wait' } })
    say({ id: 2, method: 'tools/call', params: { name: 'echo', arguments: { a: 1 } } })
    expect(JSON.parse((await answers.next()).value as string)).toMatchObject({ id: 2, result: { content: [{ text: '{"a":1}' }] } })
    say({ method: 'notifications/cancelled', params: { requestId: 1 } })
    await gaveUp
  } finally {
    bridge.kill()
  }
})
