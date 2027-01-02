import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { createServer, type Server as HttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AskUser } from '../../shared/ask-user.js'
import { OutsideTools, written, type KeptTool } from '../outside-tools.js'

const TOY = { command: process.execPath, args: [resolve(import.meta.dirname, '../../../e2e/fixtures/outside-tool.mjs')], env: { TOY_KEY: 'abc' } }
let kept: KeptTool[]
let root: string
let outside: OutsideTools
let opened: (address: string) => void = () => undefined
const cards: AskUser[] = []
const answering = (selected: string) => async (card: AskUser) => {
  cards.push(card)
  return [{ index: 0, selected: [selected] }]
}
const use = (ask: Parameters<OutsideTools['tools']>[1], raw: object) =>
  outside
    .tools(root, ask)
    .find((t) => t.name === 'use_outside_tool')!
    .run(raw, new AbortController().signal)
const nobody = (): Promise<never> => Promise.reject(new Error('nobody is to be asked'))
const CUBE = { name: 'Toy', function: 'draw_cube', arguments: { size: 2 } }

beforeEach(() => {
  kept = []
  cards.length = 0
  root = mkdtempSync(join(tmpdir(), 'forelens-outside-'))
  outside = new OutsideTools({ load: () => structuredClone(kept), save: (k) => void (kept = k), open: (a) => opened(a), text: (key) => key })
})
afterEach(() => outside.closeAll())

describe('an outside tool on this computer', () => {
  beforeEach(() => outside.add(null, [{ name: 'Toy', server: TOY }]))

  it('says what it can do, and is offered to every project', async () => {
    expect(await outside.check(kept[0]!.id)).toEqual({ tools: ['draw_cube', 'break'] })
    const [look] = outside.tools(root, nobody)
    expect((await look!.run({}, new AbortController().signal)).text).toBe('# Toy\n- draw_cube: Draws a cube.\n- break: Always fails.')
    expect((await look!.run({ name: 'Toy', functions: ['draw_cube'] }, new AbortController().signal)).text).toContain('"size"')
  })

  it('is asked about each time until the user allows it for good', async () => {
    const { text } = await use(answering('agent.permission.once'), CUBE)
    const picture = /Kept as (outside\/Toy-draw_cube-\w+\.png)\./.exec(text)![1]!
    expect(text).toContain('size 2, key abc')
    expect(readFileSync(join(root, picture)).subarray(1, 4).toString()).toBe('PNG')
    await use(answering('outside.always'), CUBE)
    expect(cards).toHaveLength(2)
    expect(cards[0]!.questions[0]!.detail).toContain('"size": 2')
    // From then on nobody is asked.
    expect((await use(nobody, CUBE)).error).toBeUndefined()
    outside.setAlways(kept[0]!.id, false)
    expect((await use(nobody, CUBE)).text).toContain('nobody is to be asked')
  })

  it('does nothing when the user does not allow it', async () => {
    expect(await use(answering('agent.permission.no'), CUBE)).toEqual({ text: 'The user does not allow it.', error: true })
    expect(existsSync(join(root, 'outside-used.txt'))).toBe(false)
  })

  it('passes on what went wrong in it', async () => {
    outside.setAlways(kept[0]!.id, true)
    expect(await use(nobody, { name: 'Toy', function: 'break' })).toEqual({ text: 'broken', error: true })
  })
})

it('one of a project is not there in another, and two are never called the same', () => {
  outside.add(null, [{ name: 'Toy', server: TOY }])
  outside.add(root, [{ name: 'Toy', server: TOY }])
  expect(outside.list(root).map((t) => t.name)).toEqual(['Toy 2'])
  expect(outside.tools(root, nobody)[0]!.description).toContain('Toy, Toy 2')
  expect(outside.tools('/another', nobody)[0]!.description).not.toContain('Toy 2')
})

it('one that does not start says why', async () => {
  outside.add(null, [{ name: 'Gone', server: { command: process.execPath, args: ['-e', 'console.error("no such licence"); process.exit(3)'], env: {} } }])
  expect(await outside.check(kept[0]!.id)).toEqual({ problem: expect.stringContaining('no such licence') })
  outside.add(null, [{ name: 'Missing', server: { command: 'no-such-program-here', args: [], env: {} } }])
  expect(await outside.check(kept[1]!.id)).toEqual({ problem: 'outside.missing' })
})

it('a long answer is kept as a file', () => {
  const text = written(root, 'Toy-list', { content: [{ type: 'text', text: 'x'.repeat(40_000) }] })
  expect(text.length).toBeLessThan(3000)
  expect(readFileSync(join(root, /outside\/\S+\.txt/.exec(text)![0]), 'utf8')).toHaveLength(40_000)
})

describe('a service that wants the user to sign in', () => {
  let service: HttpServer
  let base: string
  beforeEach(async () => {
    service = createServer((request, response) => {
      const json = (value: unknown, status = 200, headers = {}): void =>
        void response.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(value))
      const { pathname } = new URL(request.url!, base)
      let body = ''
      request.on('data', (chunk) => (body += chunk))
      request.on('end', () => {
        if (pathname === '/.well-known/oauth-protected-resource/mcp') return json({ resource: `${base}/mcp`, authorization_servers: [base] })
        if (pathname === '/.well-known/oauth-authorization-server')
          return json({
            issuer: base,
            authorization_endpoint: `${base}/authorize`,
            token_endpoint: `${base}/token`,
            registration_endpoint: `${base}/register`,
            response_types_supported: ['code'],
            code_challenge_methods_supported: ['S256'],
          })
        if (pathname === '/register') return json({ ...JSON.parse(body), client_id: 'us' }, 201)
        if (pathname === '/token') return json({ access_token: new URLSearchParams(body).get('code') === 'yes' ? 'good' : 'bad', token_type: 'Bearer' })
        if (pathname !== '/mcp') return json({}, 404)
        if (request.headers.authorization !== 'Bearer good')
          return json({}, 401, { 'www-authenticate': `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"` })
        if (request.method !== 'POST') return json({}, 405)
        const { id, method, params } = JSON.parse(body)
        if (id === undefined) return void response.writeHead(202).end()
        if (method === 'initialize')
          return json({
            jsonrpc: '2.0',
            id,
            result: { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 's', version: '1' } },
          })
        if (method === 'tools/list') return json({ jsonrpc: '2.0', id, result: { tools: [{ name: 'find', inputSchema: { type: 'object' } }] } })
        return json({ jsonrpc: '2.0', id, error: { code: -32601, message: 'no such method' } })
      })
    })
    await new Promise<void>((done) => service.listen(0, '127.0.0.1', done))
    base = `http://127.0.0.1:${(service.address() as AddressInfo).port}`
    outside.add(null, [{ name: 'Stock', server: { url: `${base}/mcp`, headers: {} } }])
  })
  afterEach(() => void service.close())

  it('is used once they have', async () => {
    const [{ id }] = kept as [KeptTool]
    expect(await outside.check(id)).toMatchObject({ signIn: true })
    opened = (address) => {
      const asked = new URL(address)
      const back = new URL(asked.searchParams.get('redirect_uri')!)
      back.search = new URLSearchParams({ code: 'yes', state: asked.searchParams.get('state')! }).toString()
      void fetch(back)
    }
    expect(await outside.signIn(id)).toEqual({ tools: ['find'] })
    expect(await outside.check(id)).toEqual({ tools: ['find'] })
  })
})
