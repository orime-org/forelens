import { describe, expect, it } from 'vitest'
import { readServers, whereOf } from '../outside-tools.js'

describe('what the user pastes to add an outside tool', () => {
  it.each([
    ['npx -y blender-mcp@latest', 'blender', { command: 'npx', args: ['-y', 'blender-mcp@latest'], env: {} }],
    ['stock-mcp --token abc', 'stock', { command: 'stock-mcp', args: ['--token', 'abc'], env: {} }],
    ['docker run -i --rm -e KEY=abc mcp/fetch', 'fetch', { command: 'docker', args: ['run', '-i', '--rm', '-e', 'KEY=abc', 'mcp/fetch'], env: {} }],
    ['uvx blender-mcp', 'blender', { command: 'uvx', args: ['blender-mcp'], env: {} }],
    [
      `npx -y @modelcontextprotocol/server-filesystem "/Users/mei/My Films" '/tmp/a b'`,
      'filesystem',
      { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '/Users/mei/My Films', '/tmp/a b'], env: {} },
    ],
    ['https://mcp.example.com/mcp', 'example', { url: 'https://mcp.example.com/mcp', headers: {} }],
  ])('takes %s', (text, name, server) => {
    expect(readServers(text)).toEqual([{ name, server }])
  })

  it('takes the settings of other programs, with or without what stands around them', () => {
    const blender = { command: 'uvx', args: ['blender-mcp'], env: { PORT: '9876' } }
    const expected = [{ name: 'Blender', server: blender }]
    expect(readServers(JSON.stringify({ mcpServers: { Blender: blender } }))).toEqual(expected)
    expect(readServers(JSON.stringify({ servers: { Blender: { type: 'stdio', ...blender } } }))).toEqual(expected)
    expect(readServers(JSON.stringify({ Blender: blender }, null, 2))).toEqual(expected)
    expect(readServers(`"Blender": ${JSON.stringify(blender)},`)).toEqual(expected)
    expect(readServers(JSON.stringify(blender))).toEqual([{ name: 'blender', server: blender }])
    expect(
      readServers('{"mcpServers":{"a":{"type":"http","url":"https://a.test/mcp","headers":{"Authorization":"Bearer x"}},"b":{"command":"b"}}}'),
    ).toHaveLength(2)
  })

  it.each(['', '{', '{"mcpServers":{}}', '{"a":{"nothing":1}}', 'one\ntwo'])('refuses %j', (text) => {
    expect(readServers(text)).toBeNull()
  })

  it('shows how a tool is reached without its secrets', () => {
    expect(whereOf({ command: 'npx', args: ['stock', '--api-key=abc', '--token', 'def', '--port', '1'], env: { KEY: 'ghi' } })).toBe(
      'npx stock --api-key=•••• --token •••• --port 1',
    )
    expect(whereOf({ url: 'https://a.test/mcp?key=abc', headers: {} })).toBe('https://a.test/mcp')
  })
})
