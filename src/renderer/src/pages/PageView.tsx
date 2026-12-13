import { useRef, useState, type JSX } from 'react'
import type { Annotation, Page } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import type { Workspace } from '../app/workspace.js'

interface Props {
  ws: Workspace
  page: Page
  t: Translate
  onClose(): void
  onAnnotate(x: number, y: number, elementText: string, at: { x: number; y: number }): void
  onPin(annotation: Annotation): void
}

// An agent's page runs no script and reaches no network: the frame allows no scripts, and the page carries its own
// policy, which applies on top of the window's (design section 7). Same-origin lets the annotation layer find the
// element under the pointer.
export function PageView({ ws, page, t, onClose, onAnnotate, onPin }: Props): JSX.Element {
  const [annotating, setAnnotating] = useState(false)
  const frame = useRef<HTMLIFrameElement>(null)
  const maker = ws.agents.find((a) => a.id === page.agentId)
  const pins = ws.annotations.filter((a) => a.on.kind === 'page' && a.on.pageId === page.id)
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
              onAnnotate(x / box.width, y / box.height, text, { x: e.clientX, y: e.clientY })
              setAnnotating(false)
            }}
          />
        )}
        {pins.map((a) => {
          const on = a.on as { x: number; y: number }
          const task = ws.tasks.find((k) => k.id === a.taskId)
          return (
            <button key={a.id} className={`pin${task?.status === 'done' ? ' done' : ''}`} style={{ left: `${on.x * 100}%`, top: `${on.y * 100}%` }} title={a.text} onClick={() => onPin(a)}>
              {ws.agents.find((x) => x.id === task?.agentId)?.name.slice(0, 1) ?? '?'}
            </button>
          )
        })}
      </div>
    </div>
  )
}
