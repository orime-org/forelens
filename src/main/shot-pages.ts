import { join } from 'node:path'
import { BrowserWindow, nativeImage, protocol } from 'electron'
import { withThree } from '../shared/shot-page.js'
import { styled } from './agent-pages.js'
import { laidTogether, markOf, samePicture } from './drawn-shot.js'
import { pathOf, serveFile } from './serve-file.js'

// A web page an agent wrote to draw a shot, photographed frame by frame: ForeLens tells the page which frame it is,
// waits until it is drawn, and takes the picture, so the video has every frame however long one takes to draw.
//
// The page is served from the project folder at forelens-shot://shot/<path> (one written for the user to read at
// forelens-shot://read/<path>, in ForeLens's style) and can load the files beside it and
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
    // ForeLens's own folder holds, among others, the targets a shot is worked towards, which are never in its picture.
    if (path.startsWith('.forelens/') && new URL(request.url).hostname === 'shot') return new Response(null, { status: 404 })
    const found = await (path.startsWith('~three/') ? serveFile(THREE_DIR, path.slice('~three/'.length), request) : serveFile(open, path, request))
    if (!found.ok || !/\.html?$/i.test(path)) return found
    const page = await found.text()
    return new Response(new URL(request.url).hostname === 'read' ? styled(page) : withThree(page), {
      headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': CSP },
    })
  })
}

// Runs in the page for every frame. CSS animations and videos stand where the shot's time says; `window.renderFrame`
// does the rest, and may be async. Two animation frames later the page has been painted. `later`: a further instant of the
// same frame, for which videos stay (they are blurred already) and words are not counted again.
async function drawFrame(at: { frame: number; seconds: number; fps: number }, first: boolean, later: boolean): Promise<string | null> {
  try {
    const page = window as unknown as { renderFrame?: (at: unknown) => unknown; forelensAt?: (at: unknown) => void }
    page.forelensAt?.(at)
    const videos = [...document.querySelectorAll('video')]
    if (first) {
      // Also those only a canvas writes with, which would load at their first letter and be too late for it.
      await Promise.all([...document.fonts].map((f) => f.load().catch(() => console.error(`the font ${f.family} could not be loaded`))))
      const images = [...document.images].filter((i) => i.loading !== 'lazy')
      await Promise.all(images.map((i) => i.decode().catch(() => console.error(`the picture ${i.src} could not be loaded`))))
      if (!page.renderFrame && videos.length === 0 && document.getAnimations().length === 0)
        return 'the page has nothing that moves: define window.renderFrame, which ForeLens calls for every frame'
    }
    await page.renderFrame?.(at)
    for (const a of document.getAnimations()) {
      a.pause()
      a.currentTime = at.seconds * 1000
    }
    await Promise.all(
      (later ? [] : videos).map(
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
    if (later) return null
    const linesOf = (block: Element): DOMRect[] => {
      const words = document.createRange()
      words.selectNodeContents(block)
      return [...words.getClientRects()].filter((r) => r.width > 0 && r.height > 0)
    }
    // The words that can be read in this picture, a block of them at a time: none of it faded by more than half.
    const blocks = new Map<Element, boolean>()
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (texts.nextNode()) {
      let block = texts.currentNode.parentElement!
      if (!texts.currentNode.textContent!.trim() || block.closest('script, style')) continue
      let clear = 1
      for (let e: Element | null = block; e; e = e.parentElement) clear *= Number(getComputedStyle(e).opacity)
      const seen = clear >= 0.5 && block.checkVisibility({ visibilityProperty: true })
      while (getComputedStyle(block).display.startsWith('inline') && block.parentElement) block = block.parentElement
      const { width, height, left, top } = block.getBoundingClientRect()
      const inside = width > 0 && height > 0 && left < innerWidth && top < innerHeight && left + width > 0 && top + height > 0
      blocks.set(block, (blocks.get(block) ?? true) && seen && inside)
    }
    const kept = window as unknown as { forelensRead?: Map<string, number>; forelensClash?: Map<string, number> }
    const count = (map: Map<string, number>, texts: string[]): void => new Set(texts).forEach((text) => map.set(text, (map.get(text) ?? 0) + 1))
    const now = [...blocks].flatMap(([block, seen]) => (seen ? [{ block, text: block.textContent!.replace(/\s+/g, ' ').trim(), lines: linesOf(block) }] : []))
    count(
      (kept.forelensRead ??= new Map()),
      now.map((w) => w.text),
    )
    // Words that run into others, or out of the picture. The same words twice in one place are a shadow or an outline.
    const inOneAnother = (a: DOMRect, b: DOMRect): boolean => {
      const [w, h] = [Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)]
      return w > 0 && h > 0 && w * h > 0.25 * Math.min(a.width * a.height, b.width * b.height)
    }
    // How tall the letters stand, whatever they are scaled by, and whether any of them lie near the edge.
    const tall = (block: Element): number => {
      const scale =
        block instanceof HTMLElement
          ? block.getBoundingClientRect().height / (block.offsetHeight || 1)
          : ((block as SVGGraphicsElement).getScreenCTM?.()?.d ?? 1)
      return parseFloat(getComputedStyle(block).fontSize) * scale
    }
    const atEdge = (l: DOMRect): boolean =>
      l.left < 0.05 * innerWidth || l.right > 0.95 * innerWidth || l.top < 0.05 * innerHeight || l.bottom > 0.95 * innerHeight
    const short = (text: string): string => `"${text.length > 40 ? `${text.slice(0, 40)}…` : text}"`
    count(
      (kept.forelensClash ??= new Map()),
      now.flatMap((a, i) => [
        ...now
          .slice(i + 1)
          .filter((b) => a.text !== b.text && !a.block.contains(b.block) && !b.block.contains(a.block))
          .filter((b) => a.lines.some((x) => b.lines.some((y) => inOneAnother(x, y))))
          .map((b) => `${short(a.text)} and ${short(b.text)} lie over each other`),
        ...(a.lines.some((l) => l.left < -2 || l.top < -2 || l.right > innerWidth + 2 || l.bottom > innerHeight + 2)
          ? [`${short(a.text)} runs out of the picture`]
          : a.lines.some(atEdge)
            ? [`${short(a.text)} lies in the outer 5% of the picture`]
            : []),
        ...(tall(a.block) < 0.055 * innerHeight - 1 ? [`${short(a.text)} is too small to be read in passing`] : []),
      ]),
    )
    return null
  } catch (error) {
    return error instanceof Error ? (error.stack ?? error.message) : String(error)
  }
}

// How long one frame may take, its loading included, before the page counts as stuck.
const FRAME_MS = 60_000

// `frames` holds what the page is told for each frame. The answer has a JPEG and a mark for each, what the page logged as
// wrong, for its words in how many of the frames they can be read, and in how many they run into others, out of the
// picture or too near its edge, or are too small (words drawn on a canvas are not known), and which of the frames in `again` came out as another picture when they were drawn once more, each after another frame than before.
// `open` holds the further instants of each frame that are to be blurred into it; `blurred` is how many frames something
// moved in meanwhile.
// ponytail: every picture is kept in memory until the video is encoded, about 0.4 MB each at 1080p; stream them to the
// encoder when shots of minutes are rendered.
export async function photographPage(
  page: string,
  frames: { frame: number; seconds: number; fps: number }[],
  size: { width: number; height: number },
  again: number[] = [],
  open: (typeof frames)[] = [],
): Promise<{
  pictures: Uint8Array[]
  marks: Uint8Array[]
  problems: string[]
  texts: { text: string; frames: number }[]
  clashes: { text: string; frames: number }[]
  unsteady: number[]
  blurred: number
}> {
  const win = new BrowserWindow({
    show: false,
    frame: false,
    useContentSize: true,
    enableLargerThanScreen: true,
    ...size,
    webPreferences: { offscreen: true, sandbox: true, backgroundThrottling: false },
  })
  const problems: string[] = []
  win.webContents.on('console-message', ({ level, message }) => {
    if ((level === 'error' || level === 'warning') && problems.length < 20) problems.push(message)
  })
  win.webContents.setAudioMuted(true)
  win.webContents.setFrameRate(240)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const said = (): string => (problems.length > 0 ? `\nThe page logged:\n${problems.join('\n')}` : '')
  const inTime = <T>(work: Promise<T>, what: string): Promise<T> => {
    let timer: NodeJS.Timeout
    return Promise.race([
      work,
      new Promise<never>((_, fail) => (timer = setTimeout(() => fail(new Error(`${what} took longer than ${FRAME_MS / 1000} seconds${said()}`)), FRAME_MS))),
    ]).finally(() => clearTimeout(timer))
  }
  try {
    await inTime(win.loadURL(`${SCHEME}://shot/${page.split('/').map(encodeURIComponent).join('/')}`), 'loading the page')
    const take = async (at: (typeof frames)[number], later = false): Promise<Electron.NativeImage> => {
      const wrong = (await inTime(
        win.webContents.executeJavaScript(`(${drawFrame.toString()})(${JSON.stringify(at)}, ${at === frames[0]}, ${later})`),
        `frame ${at.frame}`,
      )) as string | null
      if (wrong) throw new Error(`frame ${at.frame}: ${wrong}${said()}`)
      return win.webContents.capturePage()
    }
    // Most frames of most shots stand still: what is the same at the end of the open shutter is taken once.
    let blurred = 0
    const blur = async (picture: Electron.NativeImage, instants: typeof frames = []): Promise<Electron.NativeImage> => {
      if (instants.length === 0) return picture
      const [first, last] = [picture.toBitmap(), (await take(instants.at(-1)!, true)).toBitmap()]
      if (first.equals(last)) return picture
      blurred++
      const all: Uint8Array[] = [first, last]
      for (const at of instants.slice(0, -1)) all.push((await take(at, true)).toBitmap())
      return nativeImage.createFromBitmap(Buffer.from(laidTogether(all)), size)
    }
    const pictures: Uint8Array[] = []
    const marks: Uint8Array[] = []
    for (const [i, at] of frames.entries()) {
      let picture = await take(at)
      // On a busy computer the first picture can be caught before all of the page has reached the screen.
      if (at === frames[0])
        for (let n = 0; n < 10; n++) {
          await win.webContents.executeJavaScript(
            'new Promise((painted) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(painted)), 100))',
          )
          const next = await win.webContents.capturePage()
          const settled = samePicture(markOf(picture.toBitmap(), size), markOf(next.toBitmap(), size))
          picture = next
          if (settled) break
        }
      picture = await blur(picture, open[i])
      pictures.push(new Uint8Array(picture.toJPEG(95)))
      marks.push(markOf(picture.toBitmap(), size))
    }
    const [texts, clashes] = ((await win.webContents.executeJavaScript('[[...window.forelensRead], [...window.forelensClash]]')) as [string, number][][]).map(
      (all) => all.map(([text, seen]) => ({ text, frames: seen })),
    )
    const moved = blurred
    const unsteady: number[] = []
    for (const i of again) if (!samePicture(marks[i]!, markOf((await blur(await take(frames[i]!), open[i])).toBitmap(), size))) unsteady.push(i)
    return { pictures, marks, problems, texts: texts!, clashes: clashes!, unsteady, blurred: moved }
  } finally {
    win.destroy()
  }
}

// Runs in the page, once everything in it has loaded or failed to.
async function measured(): Promise<{ height: number; missing: string[] }> {
  await document.fonts.ready
  const players = [...document.querySelectorAll<HTMLMediaElement>('video, audio')]
  const loaded = players.map((p) => p.readyState >= 2 || p.error || new Promise((done) => ['loadeddata', 'error'].forEach((e) => p.addEventListener(e, done))))
  await Promise.race([Promise.all(loaded), new Promise((late) => setTimeout(late, 5000))])
  const pictures = [...document.images].filter((i) => i.naturalWidth === 0)
  return { height: document.documentElement.scrollHeight, missing: [...pictures, ...players.filter((p) => p.readyState < 2)].map((e) => e.currentSrc || e.src) }
}

const READ_WIDTH = 900
const READ_HEIGHT = 8000
// A page written for the user to read, all of its height in one picture, for the agent that wrote it to look at. What
// could not be loaded is among the problems. With `height`, the picture is that high, whatever the page holds.
export async function photographWhole(page: string, height?: number): Promise<{ picture: Uint8Array; problems: string[] }> {
  const win = new BrowserWindow({
    show: false,
    frame: false,
    useContentSize: true,
    enableLargerThanScreen: true,
    width: READ_WIDTH,
    height: height ?? 1000,
    webPreferences: { offscreen: true, sandbox: true, backgroundThrottling: false },
  })
  const problems: string[] = []
  win.webContents.on('console-message', ({ level, message, sourceId }) => {
    if ((level === 'error' || level === 'warning') && problems.length < 20) problems.push([message, decodeURIComponent(sourceId)].filter(Boolean).join(' '))
  })
  win.webContents.setAudioMuted(true)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  try {
    await win.loadURL(`${SCHEME}://read/${page.split('/').map(encodeURIComponent).join('/')}`)
    const { height: whole, missing } = (await win.webContents.executeJavaScript(`(${measured.toString()})()`)) as Awaited<ReturnType<typeof measured>>
    problems.push(...missing.map((address) => `could not be loaded: ${decodeURIComponent(address)}`))
    if (!height && whole > READ_HEIGHT) problems.push(`the page is ${whole} pixels high, too much to read; the picture shows its first ${READ_HEIGHT}`)
    win.setContentSize(READ_WIDTH, height ?? Math.min(Math.max(whole, 200), READ_HEIGHT))
    await win.webContents.executeJavaScript('new Promise((painted) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(painted)), 100))')
    return { picture: new Uint8Array((await win.webContents.capturePage()).toJPEG(85)), problems }
  } finally {
    win.destroy()
  }
}
