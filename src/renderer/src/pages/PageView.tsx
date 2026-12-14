import { useEffect, useRef, useState, type JSX } from 'react'
import type { Annotation, Page } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import { pinOf, type Workspace } from '../app/workspace.js'
import { Pin } from '../workspace/Pin.js'

interface Props {
  ws: Workspace
  page: Page
  t: Translate
  onClose(): void
  onAnnotate(x: number, y: number, elementText: string, at: { x: number; y: number }): void
  onPin(annotation: Annotation): void
  // Annotation ids lit for a few seconds after Take a look.
  highlight: ReadonlySet<string>
  // Files dropped on the page itself, which is a document of its own that the window's drop handler never sees.
  onDropFiles(transfer: DataTransfer): void
}

// An agent's page runs no script and reaches no network: the frame allows no scripts, and the page carries its own
// policy, which applies on top of the window's (design section 7). Same-origin lets the annotation layer find the
// element under the pointer.
export function PageView({ ws, page, t, onClose, onAnnotate, onPin, highlight, onDropFiles }: Props): JSX.Element {
  const [annotating, setAnnotating] = useState(false)
  const frame = useRef<HTMLIFrameElement>(null)
  const maker = ws.agents.find((a) => a.id === page.agentId)
  const pins = ws.annotations.filter((a) => a.on.kind === 'page' && a.on.pageId === page.id).map((a) => pinOf(ws, a))
  // A pin is kept at its place in the page (x across the width, y in page pixels), so it moves as the page scrolls.
  const [scrollY, setScrollY] = useState(0)
  const latestDrop = useRef(onDropFiles)
  latestDrop.current = onDropFiles
  useEffect(() => {
    const el = frame.current
    if (!el) return
    const follow = (): void => setScrollY(el.contentWindow?.scrollY ?? 0)
    // The page runs no script of its own; these listeners belong to the window and run in it.
    const over = (e: DragEvent): void => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault()
    }
    const drop = (e: DragEvent): void => {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      latestDrop.current(e.dataTransfer)
    }
    // On the window, which the page keeps when it replaces the frame's first blank document; a later page gets a new
    // window, attached on its load.
    const attach = (): void => {
      follow()
      el.contentWindow?.addEventListener('scroll', follow)
      el.contentWindow?.addEventListener('dragover', over)
      el.contentWindow?.addEventListener('drop', drop)
    }
    el.addEventListener('load', attach)
    attach()
    return () => {
      el.removeEventListener('load', attach)
      el.contentWindow?.removeEventListener('scroll', follow)
      el.contentWindow?.removeEventListener('dragover', over)
      el.contentWindow?.removeEventListener('drop', drop)
    }
  }, [page.id])
  return (
    <div className={`page-view${annotating ? ' annotating' : ''}`} data-testid="page-view">
      <div className="page-bar">
        <b>{page.title}</b>
        <span className="hint">{t('page.madeBy', { name: maker?.name ?? '' })}</span>
        <span className="sp" />
        <button data-testid="page-annotate" className={annotating ? 'annotating-on' : ''} onClick={() => setAnnotating(!annotating)}>
          {t('annotation.toggle')}
        </button>
        <button data-testid="page-close" onClick={onClose}>
          {t('page.close')}
        </button>
      </div>
      <div className="page-body">
        <iframe ref={frame} title={page.title} sandbox="allow-same-origin" srcDoc={page.html} data-testid="page-frame" />
        {annotating && (
          <div
            className="page-veil"
            data-testid="page-veil"
            onWheel={(e) => frame.current?.contentWindow?.scrollBy(0, e.deltaY)}
            onClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect()
              const x = e.clientX - box.left
              const y = e.clientY - box.top
              const el = (frame.current?.contentDocument?.elementFromPoint(x, y)?.closest('[data-choice]') ?? frame.current?.contentDocument?.elementFromPoint(x, y)) as HTMLElement | null | undefined
              const text = el?.dataset?.choice ?? el?.textContent?.trim().slice(0, 80) ?? ''
              onAnnotate(x / box.width, y + scrollY, text, { x: e.clientX, y: e.clientY })
              setAnnotating(false)
            }}
          />
        )}
        {pins.map((p) => (
          <Pin key={p.annotation.id} pin={p} lit={highlight.has(p.annotation.id)} pageScroll={scrollY} onOpen={onPin} />
        ))}
      </div>
    </div>
  )
}
