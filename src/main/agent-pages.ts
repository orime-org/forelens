import { createHash } from 'node:crypto'
import { app, ipcMain, protocol, webFrameMain, type WebContents } from 'electron'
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
  ipcMain.handle('page:show', async (event, key: unknown, html: unknown): Promise<string> => {
    const host = hash(z.string().parse(key))
    const page = { host, html: z.string().parse(html) }
    shown = page
    // A page shown again would load in the process it ran in before, which may be stuck in a loop of the old version:
    // that process is ended when the page is no longer on screen, or is on screen and does not answer. A frame just
    // replaced may still be listed, and reading it throws.
    const old = processes.get(host)
    if (old !== undefined && old !== event.sender.getOSProcessId()) {
      const showing = event.sender.mainFrame.framesInSubtree.filter((f) => !f.isDestroyed() && f.url.startsWith(`${PAGE_SCHEME}://${host}/`))
      const answers = await Promise.all(showing.map((f) => Promise.race([f.executeJavaScript('0').then(() => true, () => true), new Promise<boolean>((done) => setTimeout(() => done(false), STUCK_MS))])))
      if (answers.every((answered) => !answered)) {
        processes.delete(host)
        try {
          // The system gives the number of an ended process to other programs, so only one of the app's own is ended.
          if (running(old)) process.kill(old, 'SIGKILL')
        } catch {
          // It had already ended.
        }
        // A page loaded before the app has seen that process end would go down with it and leave the frame empty.
        for (const until = Date.now() + ENDED_MS; running(old) && Date.now() < until; ) await new Promise((done) => setTimeout(done, 20))
      }
    }
    return `${PAGE_SCHEME}://${page.host}/?${hash(page.html)}`
  })

}

// How long a page on screen may take to answer before it counts as stuck.
const STUCK_MS = 500

// How long to wait at most for the app to see that a process it ended is gone.
const ENDED_MS = 3000

const running = (pid: number): boolean => app.getAppMetrics().some((m) => m.pid === pid)

// The system process each page ran in, by its host.
const processes = new Map<string, number>()

// As after a start: no page has been shown yet.
export const forgetPages = (): void => processes.clear()

export function trackPages(contents: WebContents): void {
  contents.on('did-frame-navigate', (_event, url, _code, _status, isMainFrame, processId, routingId) => {
    const pid = webFrameMain.fromId(processId, routingId)?.osProcessId
    if (!isMainFrame && url.startsWith(`${PAGE_SCHEME}:`) && pid !== undefined) processes.set(new URL(url).hostname, pid)
  })
}

// Where a frame may not go: the window shows only the app, and a page is not replaced by what it links to. Frames
// inside a page are the page's own business.
export function staysPut({ frame, isMainFrame, url }: Electron.Event<Electron.WebContentsWillFrameNavigateEventParams>, window: Electron.WebFrameMain): boolean {
  return isMainFrame || (frame?.parent === window && !url.startsWith(`${PAGE_SCHEME}:`))
}
