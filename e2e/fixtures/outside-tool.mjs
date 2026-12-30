// Stands in for a program of others that agents can use (an MCP server over stdio): says what it was given, draws a
// picture and leaves a line in the folder it runs in each time it is used.
import { appendFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const PICTURE = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const send = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n')
createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  if (method === 'initialize')
    send(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'toy', version: '1' } })
  if (method === 'tools/list')
    send(id, {
      tools: [
        { name: 'draw_cube', description: 'Draws a cube.\nIts size is in metres.', inputSchema: { type: 'object', properties: { size: { type: 'number' } } } },
        { name: 'break', description: 'Always fails.', inputSchema: { type: 'object' } },
      ],
    })
  if (method === 'tools/call') {
    appendFileSync('outside-used.txt', `${params.name}\n`)
    if (params.name === 'break') send(id, { isError: true, content: [{ type: 'text', text: 'broken' }] })
    else
      send(id, {
        content: [
          { type: 'text', text: `size ${params.arguments.size}, key ${process.env.TOY_KEY ?? 'none'}` },
          { type: 'image', data: PICTURE, mimeType: 'image/png' },
        ],
      })
  }
})
