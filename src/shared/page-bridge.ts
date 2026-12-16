// What the window and an agent's page say to each other. The page runs apart from the window, in an origin and a
// process of its own, so the window cannot look into it and asks instead.
export const PAGE_SCHEME = 'forelens-page'

export type ToPage = { forelens: 'what-is-at'; ask: number; x: number; y: number } | { forelens: 'scroll-by'; y: number }
export type FromPage = { forelens: 'scrolled'; y: number } | { forelens: 'at'; ask: number; text: string } | { forelens: 'files-over' } | { forelens: 'files'; files: File[] }

// Runs inside the page, before anything of the page's own; it is turned into text, so it uses nothing from outside.
// Whatever it needs later is taken now: the page may give the same names to things of its own.
function pageBridge(): void {
  const host = window.parent
  const tell = (message: FromPage): void => host.postMessage(message, '*')

  // Every line a page logs crosses to the app's main process; one that never stops logging would slow the app down.
  let lines = 200
  for (const level of ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir', 'table'] as const) {
    const write = console[level].bind(console) as (...what: unknown[]) => void
    console[level] = (...what: unknown[]) => {
      if (lines-- > 0) write(...what)
    }
  }

  // What scrolls: the page itself, or the largest part of it that scrolls on its own.
  let scroller: Element | null = null
  const canScroll = (el: Element): boolean => {
    if (el.scrollHeight <= el.clientHeight) return false
    const flow = getComputedStyle(el).overflowY
    return el === document.scrollingElement ? ![el, document.body].some((e) => e && /hidden|clip/.test(getComputedStyle(e).overflowY)) : /auto|scroll/.test(flow)
  }
  const findScroller = (): Element | null => {
    if (scroller?.isConnected && canScroll(scroller)) return scroller
    const root = document.scrollingElement
    scroller = root && canScroll(root) ? root : ([...document.querySelectorAll('*')].filter(canScroll).sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0] ?? root)
    return scroller
  }
  addEventListener('scroll', () => tell({ forelens: 'scrolled', y: findScroller()?.scrollTop ?? 0 }), true)
  // A page starts at its top, whatever the one before it was scrolled to.
  tell({ forelens: 'scrolled', y: 0 })

  addEventListener('message', (e: MessageEvent<ToPage>) => {
    if (e.source !== host || !e.data) return
    if (e.data.forelens === 'scroll-by') findScroller()?.scrollBy({ top: e.data.y, behavior: 'instant' })
    if (e.data.forelens === 'what-is-at') {
      const el = document.elementFromPoint(e.data.x, e.data.y)
      const choice = el?.closest<HTMLElement>('[data-choice]')?.dataset.choice
      // The page's own ground is nothing in particular.
      const words = el instanceof HTMLElement && el !== document.body && el !== document.documentElement ? el.innerText.trim().slice(0, 80) : ''
      tell({ forelens: 'at', ask: e.data.ask, text: choice ?? words })
    }
  })

  // Files dragged over the page belong to the window, which puts a layer over the page to take them; files let go
  // before it is there are handed over. What is dragged from inside the page is the page's, also when the system says
  // it carries a file, as Windows does for a picture.
  let ownDrag = false
  addEventListener('dragstart', () => void (ownDrag = true), true)
  addEventListener('dragend', () => void (ownDrag = false), true)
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
  const doctype = /^(?:\s|<!--[^]*?-->)*<!doctype[^>]*>/i.exec(html)?.[0] ?? ''
  return `${doctype}<script>(${pageBridge.toString()})()</script>${html.slice(doctype.length)}`
}
