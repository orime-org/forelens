// What the window and an agent's page say to each other. The page runs apart from the window, in an origin and a
// process of its own, so the window cannot look into it and asks instead.
export const PAGE_SCHEME = 'forelens-page'

// An element of the page, as the child indices from its body down, and a place in it as shares of its size.
export interface PageAnchor {
  path: number[]
  x: number
  y: number
}
// Where something is in the page's view, in CSS pixels; null when it is not there any more.
export type PagePlace = { x: number; y: number } | null

export type ToPage =
  | { forelens: 'what-is-at'; ask: number; x: number; y: number }
  | { forelens: 'wheel'; x: number; y: number; dx: number; dy: number }
  | { forelens: 'watch'; anchors: Record<string, PageAnchor & { text: string }> }
export type FromPage =
  | { forelens: 'scrolled'; y: number }
  | { forelens: 'at'; ask: number; text: string; anchor: PageAnchor | null }
  | { forelens: 'placed'; places: Record<string, PagePlace> }
  | { forelens: 'files-over' }
  | { forelens: 'files'; files: File[] }

// Runs inside the page, before anything of the page's own; it is turned into text, so it uses nothing from outside.
// Whatever it needs later is taken now: the page may give the same names to things of its own.
function pageBridge(): void {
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

  // The wheel goes where a real one would: to the nearest part of the page under the pointer that can scroll that way.
  const scrolls = (el: Element, dy: number): boolean => {
    if (el === view.scrollingElement) return dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight : el.scrollTop > 0
    if (!/auto|scroll/.test(getComputedStyle(el).overflowY)) return false
    return dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0
  }

  addEventListener('message', (e: MessageEvent<ToPage>) => {
    if (e.source !== host || !e.data) return
    const message = e.data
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
      const anchor = ground || !box ? null : { path: pathOf(el), x: box.width ? (message.x - box.left) / box.width : 0, y: box.height ? (message.y - box.top) / box.height : 0 }
      tell({ forelens: 'at', ask: message.ask, text: ground ? '' : wordsOf(el), anchor })
    }
  })

  // Files dragged over the page belong to the window, which puts a layer over the page to take them; files let go
  // before it is there are handed over. What is dragged from inside the page is the page's, also when the system says
  // it carries a file, as Windows does for a picture; the pointer moves only once a drag is over.
  let ownDrag = false
  addEventListener('dragstart', () => void (ownDrag = true), true)
  for (const type of ['dragend', 'pointermove'] as const) addEventListener(type, () => void (ownDrag = false), true)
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

// The page as it is served: the bridge goes in front of everything but the doctype, which has to come before it, with
// any comments above the doctype.
export function withBridge(html: string): string {
  const doctype = /^(?:\s|<!--(?:(?!-->)[^])*-->)*<!doctype[^>]*>/i.exec(html)?.[0] ?? ''
  return `${doctype}<script>(${pageBridge.toString()})()</script>${html.slice(doctype.length)}`
}
