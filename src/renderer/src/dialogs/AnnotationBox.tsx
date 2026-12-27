import { useEffect, useRef, useState, type JSX } from 'react'
import { Plus } from 'lucide-react'
import type { AnnotationOn, Attachment } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import { annotationTarget, givenFiles, type Workspace } from '../app/workspace.js'
import { avatarColor, defaultDirector, mentionedAgent } from '../app/crew.js'
import { attachmentsFrom, FileChip, joinFiles } from '../app/files.js'
import { FileTextarea } from '../app/FileTextarea.js'
import { usePointedDialog } from './pointed-dialog.js'

export interface NoteDraft {
  on: AnnotationOn
  // Where the user pointed, in window coordinates; the box opens next to it.
  screen: { x: number; y: number }
  // What the annotation is about, quoted above the box (a timeline block, a script passage).
  quote?: string
  // The moment of the video that was pointed at, which goes along with the note.
  shown?: Attachment[]
}

interface Props {
  ws: Workspace
  draft: NoteDraft
  t: Translate
  dropping: boolean
  onCancel(): void
  onSend(text: string, files: Attachment[], to: string): void
}

export function AnnotationBox({ ws, draft, t, dropping, onCancel, onSend }: Props): JSX.Element {
  const [text, setText] = useState('')
  const [files, setFiles] = useState<Attachment[]>([])
  const { box, style, onPointerDown } = usePointedDialog(draft.screen, () => {
    if (!text.trim() && files.length === 0) onCancel()
  })
  const director = defaultDirector(ws)
  // Whoever keeps what was pointed at first, then the director, then everyone else.
  const keeper = annotationTarget(ws, draft.on, '')
  const choices = [keeper, director.id, ...ws.agents.map((a) => a.id)]
    .filter((id, i, all) => all.indexOf(id) === i)
    .flatMap((id) => ws.agents.filter((a) => a.id === id))
  // Who it goes to is picked below the text, and "@" in the text names a file. An agent's name typed after "@" picks
  // that agent as well; whichever came last counts.
  const [picked, setPicked] = useState<string | null>(null)
  const chosen = picked ?? keeper
  const write = (next: string): void => {
    const named = mentionedAgent(ws, next, files)?.id
    if (named && named !== mentionedAgent(ws, text, files)?.id) setPicked(named)
    setText(next)
  }
  useEffect(() => {
    const add = (e: Event): void => setFiles((f) => joinFiles(f, (e as CustomEvent<Attachment[]>).detail))
    window.addEventListener('forelens:note-files', add)
    return () => window.removeEventListener('forelens:note-files', add)
  }, [])
  const picker = useRef<HTMLInputElement>(null)
  const send = (): void => {
    if (!text.trim() && files.length === 0) return
    onSend(text, files, chosen)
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
      <FileTextarea
        autoFocus
        testId="annotation-text"
        value={text}
        placeholder={t('annotation.placeholder')}
        files={files}
        earlier={givenFiles(ws)}
        onValue={write}
        onFiles={setFiles}
        onSend={send}
      />
      <div className="annotation-who">
        <span className="hint">{t('annotation.to')}</span>
        {choices.map((a) => (
          <button key={a.id} data-testid={`annotation-to-${a.id}`} className={chosen === a.id ? 'on' : ''} onClick={() => setPicked(a.id)}>
            {avatarColor(a) && <span className={`who-dot avatar-${avatarColor(a)}`} />}
            {a.name}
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
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            setFiles(joinFiles(files, attachmentsFrom([...(e.target.files ?? [])])))
            e.target.value = ''
          }}
        />
        <span className="sp" />
        <button onClick={onCancel}>{t('dialog.cancel')}</button>
        <button className="primary" data-testid="annotation-send" disabled={!text.trim() && files.length === 0} onClick={send}>
          {t('annotation.send')}
        </button>
      </div>
    </dialog>
  )
}
