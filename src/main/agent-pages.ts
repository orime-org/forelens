import { createHash } from 'node:crypto'
import { ipcMain, protocol } from 'electron'
import { z } from 'zod'
import { PAGE_SCHEME, withBridge } from '../shared/page-bridge.js'

// An agent's page is served from a scheme of its own and shown in a sandboxed frame: its scripts run like those of any
// web page, in a process of their own, with no way to the window, the preload or the disk. Each page has an origin of
// its own, the same every time, so it finds what it stored and no other page does. A scheme is registered before the
// app is ready.
protocol.registerSchemesAsPrivileged([{ scheme: PAGE_SCHEME, privileges: { standard: true, secure: true } }])

const hash = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 32)

// The window shows one page at a time.
let shown = { host: '', html: '' }

export function serveAgentPages(): void {
  protocol.handle(PAGE_SCHEME, (request) =>
    new URL(request.url).hostname === shown.host ? new Response(withBridge(shown.html), { headers: { 'content-type': 'text/html; charset=utf-8' } }) : new Response(null, { status: 404 }),
  )
  // The address changes with the content, so a page made again is loaded again.
  ipcMain.handle('page:show', (_event, key: unknown, html: unknown): string => {
    shown = { host: hash(z.string().parse(key)), html: z.string().parse(html) }
    return `${PAGE_SCHEME}://${shown.host}/?${hash(shown.html)}`
  })
}

// Where a frame may not go: the window shows only the app, and a page is not replaced by what it links to. Frames
// inside a page are the page's own business.
export function staysPut({ frame, isMainFrame, url }: Electron.Event<Electron.WebContentsWillFrameNavigateEventParams>, window: Electron.WebFrameMain): boolean {
  return isMainFrame || (frame?.parent === window && !url.startsWith(`${PAGE_SCHEME}:`))
}
