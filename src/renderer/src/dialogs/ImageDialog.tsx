import { useState, type JSX } from 'react'
import type { Annotation } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import { nameOf, pinOf, type Workspace } from '../app/workspace.js'
import { SAMPLE_ESTIMATES } from '../sample/project.js'
import { Dialog } from './Dialog.js'

interface Props {
  ws: Workspace
  assetId: string
  t: Translate
  onClose(): void
  onAnnotate(x: number, y: number, at: { x: number; y: number }): void
  onSay(text: string): void
  onPin(annotation: Annotation): void
  // Annotation ids lit for a few seconds after Take a look.
  highlight: ReadonlySet<string>
}

export function ImageDialog({ ws, assetId, t, onClose, onAnnotate, onSay, onPin, highlight }: Props): JSX.Element {
  const asset = ws.assets.find((a) => a.id === assetId)!
  const [text, setText] = useState('')
  const pins = ws.annotations.filter((a) => a.on.kind === 'image' && a.on.assetId === assetId).map((a) => pinOf(ws, a))
  const title = asset.owner ? `${nameOf(ws, asset.owner)} · ${asset.label}` : asset.label
  const say = (): void => {
    if (!text.trim()) return
    onSay(text)
    setText('')
  }
  return (
    <Dialog title={title} testId="image-dialog" className="picture-dialog" onClose={onClose}>
      <div
        className="picture"
        onClick={(e) => {
          if (asset.media !== 'image') return
          const b = e.currentTarget.getBoundingClientRect()
          onAnnotate((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height, { x: e.clientX, y: e.clientY })
        }}
      >
        {asset.media === 'image' && asset.url && <img src={asset.url} alt={asset.label} />}
        {asset.media === 'video' && asset.url && <video src={asset.url} controls />}
        {asset.media === 'audio' && asset.url && <audio src={asset.url} controls />}
        {pins.map(({ annotation: a, color, letter, done }) => {
          const on = a.on as { x: number; y: number }
          return (
            <button
              key={a.id}
              className={`pin avatar-${color}${done ? ' done' : ''}${highlight.has(a.id) ? ' highlighted' : ''}`}
              data-testid={`pin-${a.id}`}
              style={{ left: `${on.x * 100}%`, top: `${on.y * 100}%` }}
              title={a.text}
              onClick={(e) => {
                e.stopPropagation()
                onPin(a)
              }}
            >
              {letter}
            </button>
          )
        })}
      </div>
      <div className="picture-say">
        <input data-testid="image-say" value={text} placeholder={t('image.sayPlaceholder')} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && say()} />
        <button onClick={onClose}>{t('dialog.close')}</button>
        <button className="primary" disabled={!text.trim()} onClick={say}>
          {t('image.redraw', { amount: t('money.usd', { amount: SAMPLE_ESTIMATES.imageUsd.toFixed(2) }) })}
        </button>
      </div>
    </Dialog>
  )
}
