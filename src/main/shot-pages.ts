import { join } from 'node:path'
import { BrowserWindow, protocol } from 'electron'
import { withThree } from '../shared/shot-page.js'
import { pathOf, serveFile } from './serve-file.js'

// A web page an agent wrote to draw a shot, photographed frame by frame: ForeLens tells the page which frame it is,
// waits until it is drawn, and takes the picture, so the video has every frame however long one takes to draw.
//
// The page is served from the project folder at forelens-shot://shot/<path> and can load the files beside it and
// Three.js, which comes with ForeLens; nothing from the network, so a shot renders the same every time.
const SCHEME = 'forelens-shot'
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }])

const THREE_DIR = join(import.meta.dirname, '../three')
const CSP = "default-src 'self' data: blob: 'unsafe-inline' 'wasm-unsafe-eval'"

export function serveShotPages(root: () => string | null): void {
  protocol.handle(SCHEME, async (request) => {
    const open = root()
    if (!open) return new Response(null, { status: 404 })
    const path = pathOf(request)
    const found = await (path.startsWith('~three/') ? serveFile(THREE_DIR, path.slice('~three/'.length), request) : serveFile(open, path, request))
    if (!found.ok || !/\.html?$/i.test(path)) return found
    return new Response(withThree(await found.text()), { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': CSP } })
  })
}

// Runs in the page for every frame. CSS animations and videos stand where the shot's time says; `window.renderFrame`
// does the rest, and may be async. Two animation frames later the page has been painted.
async function drawFrame(at: { frame: number; seconds: number; fps: number }, first: boolean): Promise<string | null> {
  try {
    const page = window as unknown as { renderFrame?: (at: unknown) => unknown }
    const videos = [...document.querySelectorAll('video')]
    if (first) {
      await document.fonts.ready
      if (!page.renderFrame && videos.length === 0 && document.getAnimations().length === 0) return 'the page has nothing that moves: define window.renderFrame, which ForeLens calls for every frame'
    }
    await page.renderFrame?.(at)
    for (const a of document.getAnimations()) {
      a.pause()
      a.currentTime = at.seconds * 1000
    }
    await Promise.all(
      videos.map(
        (v) =>
          new Promise<void>((done, fail) => {
            v.pause()
            v.onerror = () => fail(new Error(`the video ${v.currentSrc} cannot be played: ${v.error?.message ?? ''}`))
            const seek = (): void => {
              v.onseeked = () => done()
              // The middle of the frame, so rounding never lands on the one before.
              v.currentTime = Math.min((at.frame + 0.5) / at.fps, v.duration)
            }
            if (v.error) v.onerror(new Event('error'))
            else if (v.readyState >= 1) seek()
            else v.onloadedmetadata = seek
          }),
      ),
    )
    await new Promise((painted) => requestAnimationFrame(() => requestAnimationFrame(painted)))
    return null
  } catch (error) {
    return error instanceof Error ? (error.stack ?? error.message) : String(error)
  }
}

// How long one frame may take, its loading included, before the page counts as stuck.
const FRAME_MS = 60_000

// `frames` holds what the page is told for each frame. The answer has a JPEG for each, and what the page logged as
// wrong.
// ponytail: every picture is kept in memory until the video is encoded, about 0.4 MB each at 1080p; stream them to the
// encoder when shots of minutes are rendered.
export async function photographPage(page: string, frames: { frame: number; seconds: number; fps: number }[], size: { width: number; height: number }): Promise<{ pictures: Uint8Array[]; problems: string[] }> {
  const win = new BrowserWindow({ show: false, frame: false, useContentSize: true, enableLargerThanScreen: true, ...size, webPreferences: { offscreen: true, sandbox: true, backgroundThrottling: false } })
  const problems: string[] = []
  win.webContents.on('console-message', ({ level, message }) => {
    if ((level === 'error' || level === 'warning') && problems.length < 20) problems.push(message)
  })
  win.webContents.setAudioMuted(true)
  win.webContents.setFrameRate(60)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const said = (): string => (problems.length > 0 ? `\nThe page logged:\n${problems.join('\n')}` : '')
  const inTime = <T,>(work: Promise<T>, what: string): Promise<T> => {
    let timer: NodeJS.Timeout
    return Promise.race([work, new Promise<never>((_, fail) => (timer = setTimeout(() => fail(new Error(`${what} took longer than ${FRAME_MS / 1000} seconds${said()}`)), FRAME_MS)))]).finally(() => clearTimeout(timer))
  }
  try {
    await inTime(win.loadURL(`${SCHEME}://shot/${page.split('/').map(encodeURIComponent).join('/')}`), 'loading the page')
    const pictures: Uint8Array[] = []
    for (const at of frames) {
      const wrong = (await inTime(win.webContents.executeJavaScript(`(${drawFrame.toString()})(${JSON.stringify(at)}, ${at === frames[0]})`), `frame ${at.frame}`)) as string | null
      if (wrong) throw new Error(`frame ${at.frame}: ${wrong}${said()}`)
      const picture = await win.webContents.capturePage()
      pictures.push(new Uint8Array(picture.toJPEG(95)))
    }
    return { pictures, problems }
  } finally {
    win.destroy()
  }
}
