import { useState, type JSX } from 'react'
import type { Annotation } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import { nameOf, pictured, pinOf, type Workspace } from '../app/workspace.js'
import { Pin } from '../workspace/Pin.js'
import { SAMPLE_ESTIMATES } from '../sample/project.js'
import { Dialog } from './Dialog.js'

interface Props {
  ws: Workspace
  assetId: string
  t: Translate
  onClose(): void
  onAnnotate(x: number, y: number, at: { x: number; y: number }): void
  onSay(text: string): void
  // Whether every video uses this picture for whom it shows; `name` says whom, for a file without one.
  onUse(use: boolean, name?: string): void
  onPin(annotation: Annotation): void
  // Annotation ids lit for a few seconds after Take a look.
  highlight: ReadonlySet<string>
}

export function ImageDialog({ ws, assetId, t, onClose, onAnnotate, onSay, onUse, onPin, highlight }: Props): JSX.Element {
  const asset = ws.assets.find((a) => a.id === assetId)!
  const [text, setText] = useState('')
  const pins = ws.annotations.filter((a) => a.on.kind === 'image' && a.on.assetId === assetId).map((a) => pinOf(ws, a))
  const title = asset.owner ? `${nameOf(ws, asset.owner)} · ${asset.label}` : asset.label
  const name = pictured(ws, asset)
  const names = [...new Set(ws.assets.flatMap((a) => pictured(ws, a) ?? []))]
  const say = (): void => {
    if (!text.trim()) return
    onSay(text)
    setText('')
  }
  return (
    <Dialog
      title={title}
      testId="image-dialog"
      className="picture-dialog"
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose}>{t('dialog.close')}</button>
          {name && asset.url && asset.media === 'image' && (
            <button className={asset.step === 'ready' ? '' : 'primary'} data-testid="use-picture" onClick={() => onUse(asset.step !== 'ready')}>
              {t(asset.step === 'ready' ? 'image.unuse' : 'image.use')}
            </button>
          )}
          <button className={name && asset.step !== 'ready' ? '' : 'primary'} disabled={!text.trim()} onClick={say}>
            {t('image.redraw')}{ws.project.source === 'sample' && ` · ${t('inspector.about', { amount: t('money.usd', { amount: SAMPLE_ESTIMATES.imageUsd.toFixed(2) }) })}`}
          </button>
        </>
      }
    >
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
        {pins.map((p) => (
          <Pin key={p.annotation.id} pin={p} lit={highlight.has(p.annotation.id)} onOpen={onPin} />
        ))}
      </div>
      {!name && asset.media === 'image' && names.length > 0 && (
        <div className="picture-names" data-testid="picture-names">
          <span className="hint">{t('image.shows')}</span>
          {names.map((n) => (
            <button key={n} onClick={() => onUse(true, n)}>
              {n}
            </button>
          ))}
        </div>
      )}
      <input className="picture-say" data-testid="image-say" value={text} placeholder={t('image.sayPlaceholder')} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && say()} />
    </Dialog>
  )
}
