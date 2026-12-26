import { useEffect, useRef, useState, type JSX } from 'react'
import { MessageSquarePlus } from 'lucide-react'
import type { Annotation, Page } from '../../../shared/workspace/records.js'
import type { FromPage, PageAnchor, PagePlace, ToPage } from '../../../shared/page-bridge.js'
import type { Translate } from '../i18n.js'
import { pinOf, type Workspace } from '../app/workspace.js'
import { bridge } from '../bridge.js'
import { Pin } from '../workspace/Pin.js'

interface Props {
  ws: Workspace
  page: Page
  t: Translate
  onClose(): void
  onAnnotate(note: { x: number; y: number; elementText: string; anchor?: PageAnchor }, at: { x: number; y: number }): void
  onPin(annotation: Annotation): void
  // Annotation ids lit for a few seconds after Take a look.
  highlight: ReadonlySet<string>
  // Files let go on the page before the window's layer was over it.
  onFiles(files: File[]): void
  // Files are being dragged over the window.
  filesDragged: boolean
}

// A page busy with its own work may never answer; the note is made without the element's text then.
const ANSWER_MS = 500

// An agent's page runs its scripts in a frame apart from the window (src/main/agent-pages.ts), and the two talk through
// the bridge in front of the page (src/shared/page-bridge.ts).
export function PageView({ ws, page, t, onClose, onAnnotate, onPin, highlight, onFiles, filesDragged }: Props): JSX.Element {
  const [annotating, setAnnotating] = useState(false)
  const frame = useRef<HTMLIFrameElement>(null)
  const maker = ws.agents.find((a) => a.id === page.agentId)
  const pins = ws.annotations.filter((a) => a.on.kind === 'page' && a.on.pageId === page.id).map((a) => pinOf(ws, a))
  // A pin goes where the element it is on goes; a note made on the page's ground stays at its height in the page.
  const [scrollY, setScrollY] = useState(0)
  const [places, setPlaces] = useState<Record<string, PagePlace>>({})
  const anchors = Object.fromEntries(
    pins.flatMap((p) =>
      p.annotation.on.kind === 'page' && p.annotation.on.anchor ? [[p.annotation.id, { ...p.annotation.on.anchor, text: p.annotation.on.elementText }]] : [],
    ),
  )
  const anchorsKey = JSON.stringify(anchors)
  const [address, setAddress] = useState<string | null>(null)
  // Files are held over the page: a layer of the window lies over it, so they are dropped like anywhere else. The
  // pointer only moves there when no drag is going on, so a drag that ended unnoticed takes the layer away too.
  const [filesOver, setFilesOver] = useState(false)
  const latestFiles = useRef(onFiles)
  latestFiles.current = onFiles
  const answers = useRef(new Map<number, (answer: { text: string; anchor: PageAnchor | null }) => void>())
  const asked = useRef(0)
  useEffect(() => {
    let live = true
    void bridge.showPage(`${ws.project.id}/${page.id}`, page.html).then((url) => live && setAddress(url))
    return () => {
      live = false
    }
  }, [ws.project.id, page.id, page.html])
  useEffect(() => {
    const hear = (e: MessageEvent<FromPage>): void => {
      if (e.source !== frame.current?.contentWindow || !e.data) return
      if (e.data.forelens === 'scrolled') setScrollY(Number(e.data.y) || 0)
      if (e.data.forelens === 'files-over') setFilesOver(true)
      if (e.data.forelens === 'files') {
        setFilesOver(false)
        latestFiles.current([...e.data.files])
      }
      if (e.data.forelens === 'placed') setPlaces(e.data.places)
      if (e.data.forelens === 'at') answers.current.get(e.data.ask)?.({ text: String(e.data.text), anchor: e.data.anchor })
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, [])
  const tell = (message: ToPage): void => frame.current?.contentWindow?.postMessage(message, '*')
  const watch = (): void => tell({ forelens: 'watch', anchors })
  useEffect(watch, [anchorsKey, address])
  const whatIsAt = (x: number, y: number): Promise<{ text: string; anchor: PageAnchor | null }> =>
    new Promise((done) => {
      const ask = ++asked.current
      const answer = (found: { text: string; anchor: PageAnchor | null }): void => {
        answers.current.delete(ask)
        done(found)
      }
      answers.current.set(ask, answer)
      setTimeout(() => answer({ text: '', anchor: null }), ANSWER_MS)
      tell({ forelens: 'what-is-at', ask, x, y })
    })
  return (
    <div className={`page-view${annotating ? ' annotating' : ''}`} data-testid="page-view">
      <div className="page-bar">
        <b>{page.title}</b>
        <span className="hint">{t('page.madeBy', { name: maker?.name ?? '' })}</span>
        <span className="sp" />
        <button data-testid="page-annotate" className={annotating ? 'annotating-on' : ''} onClick={() => setAnnotating(!annotating)}>
          <MessageSquarePlus />
          {t('annotation.toggle')}
        </button>
        <button data-testid="page-close" onClick={onClose}>
          {t('page.close')}
        </button>
      </div>
      {/* The wheel over what lies on the page (the veil, a pin) scrolls the page beneath it. */}
      <div
        className="page-body"
        onWheel={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          tell({ forelens: 'wheel', x: e.clientX - box.left, y: e.clientY - box.top, dx: e.deltaX, dy: e.deltaY })
        }}
      >
        {address && (
          <iframe
            key={address}
            ref={frame}
            onLoad={watch}
            title={page.title}
            sandbox="allow-scripts allow-same-origin allow-forms"
            allow="clipboard-write; fullscreen"
            src={address}
            data-testid="page-frame"
          />
        )}
        {annotating && (
          <div
            className="page-veil"
            data-testid="page-veil"
            onClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect()
              const x = e.clientX - box.left
              const y = e.clientY - box.top
              const at = { x: e.clientX, y: e.clientY }
              void whatIsAt(x, y).then(({ text, anchor }) =>
                onAnnotate({ x: x / box.width, y: y + scrollY, elementText: text, ...(anchor ? { anchor } : {}) }, at),
              )
              setAnnotating(false)
            }}
          />
        )}
        {(filesOver || filesDragged) && (
          <div
            className="page-drop"
            data-testid="page-drop"
            onDragLeave={() => setFilesOver(false)}
            onDrop={() => setFilesOver(false)}
            onPointerMove={() => setFilesOver(false)}
          />
        )}
        {/* A pin on an element is drawn only while the page says where that element can be seen. */}
        {pins.map((p) =>
          p.annotation.id in anchors && !places[p.annotation.id] ? null : (
            <Pin
              key={p.annotation.id}
              pin={p}
              lit={highlight.has(p.annotation.id)}
              pageScroll={scrollY}
              at={places[p.annotation.id] ?? undefined}
              onOpen={onPin}
            />
          ),
        )}
      </div>
    </div>
  )
}
