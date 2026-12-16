import { randomUUID } from 'node:crypto'
import { app, ipcMain, protocol } from 'electron'
import { z } from 'zod'
import { PAGE_SCHEME, withBridge } from '../shared/page-bridge.js'

// An agent's page is served from a scheme of its own and shown in a sandboxed frame without allow-same-origin: its
// scripts run like those of any web page, in a process of their own, with no way to the window, the preload or the
// disk. A scheme is registered before the app is ready.
protocol.registerSchemesAsPrivileged([{ scheme: PAGE_SCHEME, privileges: { standard: true, secure: true } }])

// The window shows one page at a time; each showing has an address of its own.
let shown = { id: '', html: '' }

export function serveAgentPages(): void {
  protocol.handle(PAGE_SCHEME, (request) =>
    new URL(request.url).hostname === shown.id ? new Response(withBridge(shown.html), { headers: { 'content-type': 'text/html; charset=utf-8' } }) : new Response(null, { status: 404 }),
  )
  ipcMain.handle('page:show', (_event, html: unknown): string => {
    shown = { id: randomUUID(), html: z.string().parse(html) }
    return `${PAGE_SCHEME}://${shown.id}/`
  })
  // A link in a page does not replace the page with a blocked one.
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-frame-navigate', (details) => {
      if (!details.isMainFrame && !details.url.startsWith(`${PAGE_SCHEME}:`)) details.preventDefault()
    })
  })
}
