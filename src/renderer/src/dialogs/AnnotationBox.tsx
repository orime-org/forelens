import { useEffect, useRef, useState, type JSX } from 'react'
import { Plus } from 'lucide-react'
import type { AnnotationOn, Attachment } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import { annotationTarget, avatarColor, defaultDirector, givenFiles, mentionedAgent, withoutFileNames, type Workspace } from '../app/workspace.js'
import { attachmentsFrom, FileChip, joinFiles } from '../app/files.js'
import { FileTextarea } from '../app/FileTextarea.js'
import { SAMPLE_ESTIMATES } from '../sample/project.js'
import { usePointedDialog } from './pointed-dialog.js'

export interface NoteDraft {
  on: AnnotationOn
  // Where the user pointed, in window coordinates; the box opens next to it.
  screen: { x: number; y: number }
  // What the annotation is about, quoted above the box (a timeline block, a script passage).
  quote?: string
  // Annotating a picture asks for it to be drawn again, which has a price.
  redraw?: boolean
  // The moment of the video that was pointed at, which goes along with the note.
  shown?: Attachment[]
}

interface Props {
  ws: Workspace
  draft: NoteDraft
  t: Translate
  dropping: boolean
  onCancel(): void
  onSend(text: string, files: Attachment[]): void
}

export function AnnotationBox({ ws, draft, t, dropping, onCancel, onSend }: Props): JSX.Element {
  const [text, setText] = useState('')
  const [files, setFiles] = useState<Attachment[]>([])
  const { box, style, onPointerDown } = usePointedDialog(draft.screen, () => {
    if (!withoutMention.trim() && files.length === 0) onCancel()
  })
  const director = defaultDirector(ws)
  // Whoever keeps what was pointed at first, then the director, then everyone else.
  const keeper = annotationTarget(ws, draft.on, '')
  const choices = [keeper, director.id, ...ws.agents.map((a) => a.id)].filter((id, i, all) => all.indexOf(id) === i).flatMap((id) => ws.agents.filter((a) => a.id === id))
  const named = mentionedAgent(ws, text, files)
  const chosen = named?.id ?? keeper
  const at = named ? withoutFileNames(text, files).indexOf(`@${named.name}`) : -1
  const withoutMention = named ? (text.slice(0, at) + text.slice(at + named.name.length + 1)).trimStart() : text
  useEffect(() => {
    const add = (e: Event): void => setFiles((f) => joinFiles(f, (e as CustomEvent<Attachment[]>).detail))
    window.addEventListener('forelens:note-files', add)
    return () => window.removeEventListener('forelens:note-files', add)
  }, [])
  const picker = useRef<HTMLInputElement>(null)
  const send = (): void => {
    if (!text.trim() && files.length === 0) return
    onSend(text, files)
  }
  return (
    <dialog
      ref={box}
      className={`annotation-box${dropping ? ' dropping' : ''}`}
      style={style}
      data-testid="annotation-box"
      data-drop="note"
      onCancel={(e) => {
        e.preventDefault()
        onCancel()
      }}
      onPointerDown={onPointerDown}
    >
      {draft.quote && <div className="task-quote">{draft.quote}</div>}
      <FileTextarea autoFocus testId="annotation-text" value={text} placeholder={t('annotation.placeholder', { director: director.name })} files={files} earlier={givenFiles(ws)} onValue={setText} onFiles={setFiles} onSend={send} />
      <div className="annotation-who">
        {choices.map((a) => (
          <button key={a.id} data-testid={`annotation-to-${a.id}`} className={chosen === a.id ? 'on' : ''} onClick={() => setText(`@${a.name} ${withoutMention}`)}>
            {avatarColor(a) && <span className={`who-dot avatar-${avatarColor(a)}`} />}@{a.name}
          </button>
        ))}
      </div>
      {files.length > 0 && (
        <div className="attachments">
          {files.map((f) => (
            <FileChip key={f.id} file={f} onRemove={() => setFiles(files.filter((x) => x.id !== f.id))} />
          ))}
        </div>
      )}
      <div className="annotation-actions">
        <button className="icon-button" title={t('chat.addFile')} onClick={() => picker.current?.click()}>
          <Plus />
        </button>
        <input ref={picker} type="file" multiple hidden onChange={(e) => {
          setFiles(joinFiles(files, attachmentsFrom([...(e.target.files ?? [])])))
          e.target.value = ''
        }} />
        <span className="sp" />
        <button onClick={onCancel}>{t('dialog.cancel')}</button>
        <button className="primary" data-testid="annotation-send" disabled={!text.trim() && files.length === 0} onClick={send}>
          {draft.redraw && ws.project.source === 'sample' ? t('annotation.sendRedraw', { amount: t('money.usd', { amount: SAMPLE_ESTIMATES.imageUsd.toFixed(2) }) }) : t('annotation.send')}
        </button>
      </div>
    </dialog>
  )
}
