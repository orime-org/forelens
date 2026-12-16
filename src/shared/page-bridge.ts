// What the window and an agent's page say to each other. The page runs apart from the window, in an origin and a
// process of its own, so the window cannot look into it and asks instead.
export const PAGE_SCHEME = 'forelens-page'

export type ToPage = { forelens: 'what-is-at'; ask: number; x: number; y: number } | { forelens: 'scroll-by'; y: number }
export type FromPage = { forelens: 'scrolled'; y: number } | { forelens: 'at'; ask: number; text: string } | { forelens: 'files-over' }

// Runs inside the page, before anything of the page's own; it is turned into text, so it uses nothing from outside.
function pageBridge(): void {
  const tell = (message: FromPage): void => parent.postMessage(message, '*')
  addEventListener('message', (e: MessageEvent<ToPage>) => {
    if (e.source !== parent || !e.data) return
    if (e.data.forelens === 'scroll-by') scrollBy(0, e.data.y)
    if (e.data.forelens === 'what-is-at') {
      const el = document.elementFromPoint(e.data.x, e.data.y)
      const choice = el?.closest<HTMLElement>('[data-choice]')?.dataset.choice
      tell({ forelens: 'at', ask: e.data.ask, text: choice ?? el?.textContent?.trim().slice(0, 80) ?? '' })
    }
  })
  addEventListener('scroll', () => tell({ forelens: 'scrolled', y: scrollY }))
  // Files dragged over the page belong to the window, which puts a layer over the page to take them.
  for (const type of ['dragenter', 'dragover', 'drop'] as const) {
    addEventListener(type, (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      if (type !== 'drop') tell({ forelens: 'files-over' })
    })
  }
}

// The page as it is served: the bridge goes in front of everything but the doctype, which has to stay first.
export function withBridge(html: string): string {
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html)?.[0] ?? ''
  return `${doctype}<script>(${pageBridge.toString()})()</script>${html.slice(doctype.length)}`
}
