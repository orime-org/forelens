// What the window and an agent's page say to each other. The page runs apart from the window, in an origin and a
// process of its own, so the window cannot look into it and asks instead.
import { keepControls } from './player.js'
import { boxOfWords, rangesOf } from './text-ranges.js'

export const PAGE_SCHEME = 'forelens-page'

// An element of the page, as the child indices from its body down, and a place in it as shares of its size.
export interface PageAnchor {
  path: number[]
  x: number
  y: number
}
// Where something is in the page's view, in CSS pixels; null when it is not there any more.
export type PagePlace = { x: number; y: number } | null

// The notes on a page the user reads: on words, and on a point of a picture or a moment of a video, which are files of
// the project.
export interface PageNotes {
  words: { id: string; quote: string; done: boolean }[]
  points: { id: string; file: string; x: number; y: number; seconds?: number }[]
}
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export type ToPage =
  // From then on what the user selects or points at is told, for a note on it.
  | { forelens: 'notes'; notes: PageNotes }
  // Brings what a note is on into view, and a video to its moment.
  | { forelens: 'go-to'; id: string }
  | { forelens: 'what-is-at'; ask: number; x: number; y: number }
  | { forelens: 'wheel'; x: number; y: number; dx: number; dy: number }
  | { forelens: 'watch'; anchors: Record<string, PageAnchor & { text: string }> }
export type FromPage =
  | { forelens: 'scrolled'; y: number }
  | { forelens: 'at'; ask: number; text: string; anchor: PageAnchor | null }
  | { forelens: 'placed'; places: Record<string, PagePlace> }
  // The words selected and the box around them; null when nothing is.
  | { forelens: 'selected'; words: { quote: string; box: Box } | null }
  // A picture or video was pointed at: which file, where on it as shares of its size, and where that is on the page.
  | { forelens: 'pointed'; file: string; x: number; y: number; seconds?: number; at: { x: number; y: number }; box: Box }
  // The pointer is on the player of a sound, which keeps the clicks: where it is, for a button beside them. `seconds`:
  // where it stands.
  | { forelens: 'player'; player: { file: string; seconds: number; box: Box } | null }
  | { forelens: 'mark'; id: string }
  // A link was followed: a file of the project by its path, or an address.
  | { forelens: 'open'; href: string }
  | { forelens: 'files-over' }
  | { forelens: 'files'; files: File[] }

// Runs inside the page, before anything of the page's own; it is turned into text, so it uses nothing from outside.
// Whatever it needs later is taken now: the page may give the same names to things of its own.
function pageBridge(rangesOfWords: typeof rangesOf, boxAround: typeof boxOfWords, keep: typeof keepControls): void {
  keep(document)
  // A player's controls stand below its picture, so that all of it can be seen and pointed at while they are there.
  const players = new CSSStyleSheet()
  players.replaceSync(
    'video[controls]{box-sizing:content-box;padding:0 0 64px!important;overflow:visible!important;object-fit:contain;background:#000}video[controls]::-webkit-media-controls{transform:translateY(64px)}',
  )
  document.adoptedStyleSheets.push(players)
  const host = window.parent
  const tell = (message: FromPage): void => host.postMessage(message, '*')
  const view = document

  // Every line a page logs crosses to the app's main process; one that never stops logging would slow the app down.
  let lines = 200
  for (const level of ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir', 'table'] as const) {
    const write = console[level].bind(console) as (...what: unknown[]) => void
    console[level] = (...what: unknown[]) => {
      if (lines-- > 0) write(...what)
    }
  }

  const pathOf = (el: Element): number[] => {
    const path: number[] = []
    for (let at: Element = el; at !== view.body && at.parentElement; at = at.parentElement) path.unshift([...at.parentElement.children].indexOf(at))
    return path
  }
  const elementAt = (path: number[]): Element | null => path.reduce<Element | null>((el, i) => el?.children[i] ?? null, view.body)

  // Notes are pinned to elements, and the pins follow them wherever the page scrolls or draws them; the page's own
  // scroll is told too, for notes made on its ground.
  // A note is found by its place first and checked against the words it quotes; when the page has changed and those
  // words are elsewhere, it moves to them (Hypothesis anchors notes the same way: a position, then the quoted text).
  let watched: Record<string, PageAnchor & { text: string }> = {}
  let told = ''
  let changes = 0
  new MutationObserver(() => void changes++).observe(view, { subtree: true, childList: true, characterData: true })
  const found = new Map<string, { path: number[]; at: number }>()
  const elementOf = (id: string, anchor: PageAnchor & { text: string }): Element | null => {
    const known = found.get(id)
    const el = elementAt(known?.path ?? anchor.path)
    if (!anchor.text || wordsOf(el) === anchor.text || known?.at === changes) return el
    const moved = [...view.body.querySelectorAll('*')].find((e) => wordsOf(e) === anchor.text)
    found.set(id, { path: moved ? pathOf(moved) : (known?.path ?? anchor.path), at: changes })
    return moved ?? el
  }
  const follow = (): void => {
    const places: Record<string, PagePlace> = {}
    for (const [id, anchor] of Object.entries(watched)) {
      const el = elementOf(id, anchor)
      const box = el?.getBoundingClientRect()
      const point = box && { x: box.left + anchor.x * box.width, y: box.top + anchor.y * box.height }
      // Only where the element can be seen there: not hidden, scrolled away under something, or covered.
      const seen = point && view.elementFromPoint(point.x, point.y)
      places[id] = point && el && seen && el.contains(seen) ? point : null
    }
    for (const note of notes?.points ?? []) {
      const el = mediaOf(note.file).find((m) => note.seconds === undefined || !(m instanceof HTMLMediaElement) || Math.abs(m.currentTime - note.seconds) < 0.5)
      const box = el && pictureOf(el)
      places[note.id] = box ? { x: box.left + note.x * box.width, y: box.top + note.y * box.height } : null
    }
    const now = JSON.stringify([places, view.scrollingElement?.scrollTop ?? 0])
    if (now !== told) {
      told = now
      tell({ forelens: 'placed', places })
      tell({ forelens: 'scrolled', y: view.scrollingElement?.scrollTop ?? 0 })
    }
    requestAnimationFrame(follow)
  }
  requestAnimationFrame(follow)

  // The words a note is about: those of the control or of the element whose own text was pointed at; the page's ground
  // and the boxes that only hold other things say nothing.
  const wordsOf = (el: Element | null): string => {
    if (!el) return ''
    const choice = el.closest<HTMLElement>('[data-choice]')?.dataset.choice
    if (choice) return choice
    const own = el.closest('button, a, label, summary') ?? ([...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) ? el : null)
    return ((own instanceof HTMLElement ? own.innerText : own?.textContent) ?? '').trim().slice(0, 80)
  }

  // Notes on a page the user reads. The marks are drawn over the words, so the page itself does not change.
  let notes: PageNotes | null = null
  let marked: { range: Range; id: string }[] = []
  // The path in the project folder of what an element shows or leads to; null when it is not a file of it.
  const fileAt = (address: string): string | null => {
    const url = URL.canParse(address, view.baseURI) ? new URL(address, view.baseURI) : null
    return url && url.protocol === location.protocol && url.host === location.host ? decodeURIComponent(url.pathname).slice(1) : null
  }
  const shownBy = (el: Element): string | null => (el instanceof HTMLImageElement || el instanceof HTMLMediaElement ? fileAt(el.currentSrc || el.src) : null)
  // Where a picture or video shows its picture: a player's controls stand below it, in its padding.
  const pictureOf = (el: Element): DOMRect => {
    const { x, y, width, height } = el.getBoundingClientRect()
    return new DOMRect(x, y, width, height - (el instanceof HTMLVideoElement ? parseFloat(getComputedStyle(el).paddingBottom) : 0))
  }
  const mediaOf = (file: string): Element[] => [...view.querySelectorAll('img, video, audio')].filter((el) => shownBy(el)?.normalize() === file.normalize())
  const mark = (): void => {
    if (!notes || !view.body) return
    marked = notes.words.flatMap(({ id, quote }) => rangesOfWords(view.body, quote).map((range) => ({ range, id })))
    for (const done of [false, true]) {
      const ids = new Set(notes.words.filter((w) => w.done === done).map((w) => w.id))
      CSS.highlights.set(done ? 'forelens-note-done' : 'forelens-note', new Highlight(...marked.filter((m) => ids.has(m.id)).map((m) => m.range)))
    }
  }
  const tellSelection = (): void => {
    const chosen = getSelection()
    if (!notes) return
    const quote = chosen && !chosen.isCollapsed ? chosen.toString().trim() : ''
    if (!quote) return tell({ forelens: 'selected', words: null })
    const box = boxAround(chosen!.getRangeAt(0))
    tell({ forelens: 'selected', words: { quote, box: { x: box.right, y: box.top, width: 0, height: box.bottom - box.top } } })
  }
  view.addEventListener('selectionchange', tellSelection)
  view.addEventListener('scroll', tellSelection, true)
  let player: HTMLMediaElement | null = null
  const tellPlayer = (): void => {
    const file = player && shownBy(player)
    if (!notes) return
    if (!player || !file) return tell({ forelens: 'player', player: null })
    const { x, y, width, height } = player.getBoundingClientRect()
    const seconds = Math.round(player.currentTime * 10) / 10
    tell({ forelens: 'player', player: { file, seconds, box: { x, y, width, height } } })
  }
  // The button stands in the window, over the page: going onto it leaves the page without entering anything else in it.
  addEventListener('pointerover', (e) => {
    const on = e.target instanceof HTMLAudioElement && e.target.controls ? e.target : null
    if (on === player) return
    player = on
    tellPlayer()
  })
  for (const type of ['timeupdate', 'seeked', 'scroll']) view.addEventListener(type, () => player && tellPlayer(), true)
  addEventListener(
    'click',
    (e) => {
      if (!notes || !(e.target instanceof Element)) return
      const link = e.target.closest<HTMLAnchorElement>('a[href]')
      if (link) {
        if (link.getAttribute('href')!.startsWith('#')) return
        e.preventDefault()
        return tell({ forelens: 'open', href: fileAt(link.href)?.split('/').map(encodeURIComponent).join('/') ?? link.href })
      }
      const file = e.target instanceof HTMLAudioElement ? null : shownBy(e.target)
      const box = pictureOf(e.target)
      const video = e.target instanceof HTMLVideoElement ? e.target : null
      if (file && !e.target.closest('button, label, summary') && !(video && e.clientY > box.bottom)) {
        e.preventDefault()
        e.stopPropagation()
        video?.pause()
        return tell({
          forelens: 'pointed',
          file,
          x: (e.clientX - box.left) / box.width,
          y: (e.clientY - box.top) / box.height,
          ...(video ? { seconds: Math.round(video.currentTime * 10) / 10 } : {}),
          at: { x: e.clientX, y: e.clientY },
          box: { x: box.x, y: box.y, width: box.width, height: box.height },
        })
      }
      const hit = marked.find(({ range }) =>
        [...range.getClientRects()].some((r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom),
      )
      if (hit && getSelection()?.isCollapsed) tell({ forelens: 'mark', id: hit.id })
    },
    true,
  )
  const goTo = (id: string): void => {
    const point = notes?.points.find((p) => p.id === id)
    const el = point ? mediaOf(point.file)[0] : marked.find((m) => m.id === id)?.range.startContainer.parentElement
    el?.scrollIntoView({ block: 'center' })
    if (el instanceof HTMLMediaElement && point?.seconds !== undefined) el.currentTime = point.seconds
  }

  // The wheel goes where a real one would: to the nearest part of the page under the pointer that can scroll that way.
  const scrolls = (el: Element, dy: number): boolean => {
    if (el === view.scrollingElement) return dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight : el.scrollTop > 0
    if (!/auto|scroll/.test(getComputedStyle(el).overflowY)) return false
    return dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0
  }

  addEventListener('message', (e: MessageEvent<ToPage>) => {
    if (e.source !== host || !e.data) return
    const message = e.data
    if (message.forelens === 'notes') {
      if (!notes) new MutationObserver(mark).observe(view.body, { subtree: true, childList: true, characterData: true })
      notes = message.notes
      view.documentElement.dataset.notes = ''
      mark()
      told = ''
    }
    if (message.forelens === 'go-to') goTo(message.id)
    if (message.forelens === 'watch') {
      watched = message.anchors
      found.clear()
      told = ''
    }
    if (message.forelens === 'wheel') {
      let el: Element | null = view.elementFromPoint(message.x, message.y)
      while (el && !scrolls(el, message.dy)) el = el.parentElement
      ;(el ?? view.scrollingElement)?.scrollBy({ left: message.dx, top: message.dy, behavior: 'instant' })
    }
    if (message.forelens === 'what-is-at') {
      const el = view.elementFromPoint(message.x, message.y)
      const ground = !el || el === view.body || el === view.documentElement
      const box = el?.getBoundingClientRect()
      const anchor =
        ground || !box
          ? null
          : { path: pathOf(el), x: box.width ? (message.x - box.left) / box.width : 0, y: box.height ? (message.y - box.top) / box.height : 0 }
      tell({ forelens: 'at', ask: message.ask, text: ground ? '' : wordsOf(el), anchor })
    }
  })

  // Files dragged over the page belong to the window, which puts a layer over the page to take them; files let go
  // before it is there are handed over. What is dragged from inside the page is the page's, also when the system says
  // it carries a file, as Windows does for a picture; the pointer moves only once a drag is over.
  let ownDrag = false
  addEventListener('dragstart', () => void (ownDrag = true), true)
  for (const type of ['dragend', 'pointermove'] as const) addEventListener(type, (e) => void (ownDrag &&= !e.isTrusted), true)
  for (const type of ['dragenter', 'dragover', 'drop'] as const) {
    addEventListener(type, (e) => {
      if (ownDrag || !e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      if (type !== 'drop') return tell({ forelens: 'files-over' })
      const files = [...e.dataTransfer.items].flatMap((item) => (item.webkitGetAsEntry()?.isFile ? (item.getAsFile() ?? []) : []))
      tell({ forelens: 'files', files })
    })
  }
}

// The page as it is served: the bridge, and a style when it has one, go in front of everything but the doctype, which has
// to come before them, with any comments above the doctype.
export function withBridge(html: string, style = ''): string {
  return inFront(html, `<script>(${pageBridge.toString()})(${rangesOf.toString()}, ${boxOfWords.toString()}, ${keepControls.toString()})</script>${style}`)
}
export function inFront(html: string, what: string): string {
  const doctype = /^(?:\s|<!--(?:(?!-->)[^])*-->)*<!doctype[^>]*>/i.exec(html)?.[0] ?? ''
  return `${doctype}${what}${html.slice(doctype.length)}`
}
