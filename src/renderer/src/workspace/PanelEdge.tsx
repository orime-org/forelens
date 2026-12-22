import type { JSX } from 'react'
import type { Translate } from '../i18n.js'

const KEPT = 'agent-panel-width'

// Kept for this machine, not in the project: it goes with the user's window.
function setWidth(px: string | null): void {
  if (px === null) document.documentElement.style.removeProperty('--agent-chosen')
  else document.documentElement.style.setProperty('--agent-chosen', `${px}px`)
}
setWidth(localStorage.getItem(KEPT))

// The line between the agent's panel and the main area: dragged to set the panel's width, double-clicked for the usual one.
export function PanelEdge({ t }: { t: Translate }): JSX.Element {
  const width = (el: HTMLElement): number => el.parentElement!.getBoundingClientRect().width
  return (
    <div
      className="panel-edge"
      data-testid="panel-edge"
      title={t('agent.panelEdge')}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
        setWidth(String(Math.round(e.clientX - e.currentTarget.parentElement!.getBoundingClientRect().left)))
      }}
      onPointerUp={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId) || !document.documentElement.style.getPropertyValue('--agent-chosen')) return
        // What the panel really took, not how far past its limit the pointer went.
        const px = String(Math.round(width(e.currentTarget)))
        setWidth(px)
        localStorage.setItem(KEPT, px)
      }}
      onDoubleClick={() => {
        setWidth(null)
        localStorage.removeItem(KEPT)
      }}
    />
  )
}
