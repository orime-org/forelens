#!/usr/bin/env node
// Stands in for the driver that operates other software: two programs with a window each. What it is told goes, a line
// each, into the file named by DRIVER_LOG; the permissions it has are in DRIVER_GRANTS, read anew at each start.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const [mode, ...rest] = process.argv.slice(2)
const PICTURE = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const note = (line) => appendFileSync(process.env.DRIVER_LOG, `${line}\n`)
if (mode === 'serve') {
  note('serve')
  process.on('SIGTERM', () => (note('ended'), process.exit()))
  writeFileSync(rest[rest.indexOf('--socket') + 1], '')
  setInterval(() => undefined, 1000)
} else {
  const granted = readFileSync(process.env.DRIVER_GRANTS, 'utf8') === 'yes'
  const APPS = [
    { name: 'Editor', bundle_id: 'org.example.editor', launch_path: null, pid: 11, window_id: 111 },
    { name: 'Letters', bundle_id: 'org.example.letters', launch_path: null, pid: 22, window_id: 222 },
    { name: 'Terminal', bundle_id: 'com.apple.Terminal', launch_path: null, pid: 33, window_id: 333 },
  ]
  const answer = (name, args) => {
    if (name === 'check_permissions') return { structuredContent: { accessibility: granted, screen_recording: granted } }
    if (name === 'list_apps') return { structuredContent: { apps: APPS } }
    if (name === 'list_windows') return { structuredContent: { windows: APPS.filter((a) => a.bundle_id === args.app || a.pid === args.pid) } }
    if (name === 'get_window_state') return { content: [{ type: 'text', text: 'a window' }, { type: 'image', data: PICTURE, mimeType: 'image/png' }] }
    // Never answers: what the user's stop has to end.
    if (name === 'drag') return null
    return {}
  }
  const send = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n')
  createInterface({ input: process.stdin }).on('line', (line) => {
    const { id, method, params } = JSON.parse(line)
    if (method === 'initialize')
      send(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'driver', version: '1' } })
    if (method === 'tools/list')
      send(id, {
        tools: ['click', 'get_desktop_state'].map((name) => ({
          name,
          description: `Does ${name}.\nMore about it.`,
          inputSchema: { type: 'object', properties: { pid: { type: 'number' }, scope: { type: 'string' } } },
        })),
      })
    if (method === 'tools/call') {
      if (!/^(check_|list_)/.test(params.name) || params.arguments.session) note(`${params.name} ${JSON.stringify(params.arguments)}`)
      const result = answer(params.name, params.arguments)
      if (result) send(id, { content: [{ type: 'text', text: `${params.name} done` }], ...result })
    }
  })
}
