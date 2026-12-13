import { useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react'
import type { AnnotationOn, Attachment } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import type { Workspace } from '../app/workspace.js'
import { attachmentsFrom, FileChip } from '../app/files.js'
import { SAMPLE_ESTIMATES } from '../sample/project.js'

export interface NoteDraft {
  on: AnnotationOn
  // Where the user pointed, in window coordinates; the box opens next to it.
  screen: { x: number; y: number }
  defaultAgentId: string
  // What the annotation is about, quoted above the box (a timeline block, a script passage).
  quote?: string
  // Annotating a picture asks for it to be drawn again, which has a price.
  redraw?: boolean
}

interface Props {
  ws: Workspace
  draft: NoteDraft
  t: Translate
  dropping: boolean
  onCancel(): void
  onSend(text: string, files: Attachment[], agentId: string): void
}

export function AnnotationBox({ ws, draft, t, dropping, onCancel, onSend }: Props): JSX.Element {
  const [text, setText] = useState('')
  const [files, setFiles] = useState<Attachment[]>([])
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(draft.screen)
  const director = ws.agents.find((a) => a.template === 'director')!
  const choices = [draft.defaultAgentId, director.id, ...ws.agents.map((a) => a.id)].filter((id, i, all) => all.indexOf(id) === i)
  const mention = /@(\S+)/.exec(text)?.[1]
  const chosen = ws.agents.find((a) => a.name === mention)?.id ?? draft.defaultAgentId
  // The box stays inside the window.
  useLayoutEffect(() => {
    const b = box.current!.getBoundingClientRect()
    setPos({ x: Math.max(8, Math.min(draft.screen.x + 12, window.innerWidth - b.width - 8)), y: Math.max(8, Math.min(draft.screen.y + 12, window.innerHeight - b.height - 8)) })
  }, [draft.screen])
  useEffect(() => {
    const add = (e: Event): void => setFiles((f) => [...f, ...(e as CustomEvent<Attachment[]>).detail])
    window.addEventListener('forelens:note-files', add)
    return () => window.removeEventListener('forelens:note-files', add)
  }, [])
  const picker = useRef<HTMLInputElement>(null)
  const send = (): void => {
    if (!text.trim() && files.length === 0) return
    onSend(text, files, chosen)
  }
  return (
    <div ref={box} className={`annotation-box${dropping ? ' dropping' : ''}`} style={{ left: pos.x, top: pos.y }} data-testid="annotation-box" data-drop="note">
      {draft.quote && <div className="task-quote">{draft.quote}</div>}
      <textarea
        autoFocus
        data-testid="annotation-text"
        value={text}
        placeholder={t('annotation.placeholder', { director: director.name })}
        onChange={(e) => setText(e.target.value)}
        onPaste={(e) => {
          if (e.clipboardData.files.length > 0) {
            e.preventDefault()
            setFiles([...files, ...attachmentsFrom([...e.clipboardData.files])])
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            send()
          }
          if (e.key === 'Escape') onCancel()
        }}
      />
      <div className="annotation-who">
        {choices.map((id) => {
          const a = ws.agents.find((x) => x.id === id)!
          return (
            <button key={id} data-testid={`annotation-to-${id}`} className={chosen === id ? 'on' : ''} onClick={() => setText(`@${a.name} ${text.replace(/^@\S+\s*/, '')}`)}>
              @{a.name}
            </button>
          )
        })}
      </div>
      {files.length > 0 && (
        <div className="attachments">
          {files.map((f) => (
            <FileChip key={f.id} file={f} onRemove={() => setFiles(files.filter((x) => x.id !== f.id))} />
          ))}
        </div>
      )}
      <div className="annotation-actions">
        <button className="composer-plus" onClick={() => picker.current?.click()}>
          +
        </button>
        <input ref={picker} type="file" multiple hidden onChange={(e) => setFiles([...files, ...attachmentsFrom([...(e.target.files ?? [])])])} />
        <span className="sp" />
        <button onClick={onCancel}>{t('dialog.cancel')}</button>
        <button className="primary" data-testid="annotation-send" disabled={!text.trim() && files.length === 0} onClick={send}>
          {draft.redraw ? t('annotation.sendRedraw', { amount: t('money.usd', { amount: SAMPLE_ESTIMATES.imageUsd.toFixed(2) }) }) : t('annotation.send')}
        </button>
      </div>
    </div>
  )
}
