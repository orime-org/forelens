import { useState, type JSX } from 'react'
import type { Annotation, Asset } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import type { Workspace } from '../app/workspace.js'
import { SAMPLE_ESTIMATES } from '../sample/project.js'
import { Dialog } from './Dialog.js'

interface Props {
  ws: Workspace
  assetId: string
  t: Translate
  onClose(): void
  onAnnotate(x: number, y: number, at: { x: number; y: number }, agentId: string): void
  onSay(text: string, agentId: string): void
  onPin(annotation: Annotation): void
}

// Who an image belongs to: lighting references to the lighting agent, location pictures to the location agent,
// people and props to art, anything else to the AIGC agent (demo L1251-1255).
function ownerAgent(ws: Workspace, asset: Asset): string {
  const by = (template: string): string | undefined => ws.agents.find((a) => a.template === template)?.id
  if (asset.kind === 'lighting') return by('lighting') ?? by('director')!
  if (asset.kind === 'location') return ws.agents.find((a) => a.boundEntityId === asset.owner)?.id ?? by('director')!
  if (asset.kind === 'reference') return by('art') ?? by('director')!
  return by('aigc') ?? by('director')!
}

export function ImageDialog({ ws, assetId, t, onClose, onAnnotate, onSay, onPin }: Props): JSX.Element {
  const asset = ws.assets.find((a) => a.id === assetId)!
  const [text, setText] = useState('')
  const agentId = ownerAgent(ws, asset)
  const pins = ws.annotations.filter((a) => a.on.kind === 'image' && a.on.assetId === assetId)
  const owner = ws.agents.find((a) => a.boundEntityId === asset.owner)?.name ?? asset.owner
  const say = (): void => {
    if (!text.trim()) return
    onSay(text, agentId)
    setText('')
  }
  return (
    <Dialog title={`${owner} · ${asset.label}`} testId="image-dialog" className="picture-dialog" onClose={onClose}>
      <div
        className="picture"
        onClick={(e) => {
          if (asset.media !== 'image') return
          const b = e.currentTarget.getBoundingClientRect()
          onAnnotate((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height, { x: e.clientX, y: e.clientY }, agentId)
        }}
      >
        {asset.media === 'image' && asset.url && <img src={asset.url} alt={asset.label} />}
        {asset.media === 'video' && asset.url && <video src={asset.url} controls />}
        {asset.media === 'audio' && asset.url && <audio src={asset.url} controls />}
        {pins.map((a) => {
          const on = a.on as { x: number; y: number }
          return (
            <button
              key={a.id}
              className="pin"
              style={{ left: `${on.x * 100}%`, top: `${on.y * 100}%` }}
              title={a.text}
              onClick={(e) => {
                e.stopPropagation()
                onPin(a)
              }}
            >
              {ws.agents.find((x) => x.id === ws.tasks.find((k) => k.id === a.taskId)?.agentId)?.name.slice(0, 1)}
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
