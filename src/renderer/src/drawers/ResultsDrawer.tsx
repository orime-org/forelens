import { useContext, useMemo, useState, type JSX } from 'react'
import { X } from 'lucide-react'
import type { Annotation } from '../../../shared/workspace/records.js'
import { sceneLabel, type Translate } from '../i18n.js'
import { resultsOf } from '../app/library.js'
import { pinOf, type Workspace, type WorkspaceAction } from '../app/workspace.js'
import { annotationPlace } from '../workspace/AgentPanel.js'
import { FileOpening, MadeRow, useProjectFiles } from '../workspace/MadeFiles.js'

interface Props {
  ws: Workspace
  dispatch(action: WorkspaceAction): void
  sceneId: string
  t: Translate
  onClose(): void
  onNote(annotation: Annotation): void
  // Shows a version of the scene in the finished view; the sample's have no file of their own.
  onVersion(generationId: string): void
}

// Everything made for one scene, the newest first, and the notes on it: the one place to look at what came out and to
// say what to change, on one result or on the whole scene.
export function ResultsDrawer({ ws, dispatch, sceneId, t, onClose, onNote, onVersion }: Props): JSX.Element | null {
  const files = useProjectFiles(ws.project.root)
  const openFile = useContext(FileOpening)
  const [text, setText] = useState('')
  const index = ws.scenes.findIndex((s) => s.id === sceneId)
  const { groups, running, notes } = useMemo(() => resultsOf(ws, files ?? [], sceneId, t), [ws, files, sceneId, t])
  if (index < 0) return null
  const say = (): void => {
    if (!text.trim()) return
    dispatch({ type: 'annotate', on: { kind: 'scene', sceneId }, text, attachments: [] })
    setText('')
  }
  return (
    <aside className="drawer" data-testid="results-drawer">
      <div className="drawer-head">
        <h3>{t('results.heading', { scene: sceneLabel(t, index, ws.scenes[index]!.title) })}</h3>
        <button className="icon-button" data-testid="results-close" title={t('dialog.close')} onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="drawer-body">
        {running.map((title) => (
          <p key={title} className="hint shimmer" data-testid="results-running">
            {t('results.running', { title })}
          </p>
        ))}
        {files !== null && groups.length === 0 && running.length === 0 && (
          <p className="hint" data-testid="results-none">
            {t('results.none')}
          </p>
        )}
        {groups.map(({ kind, results }) => (
          <section key={kind} data-testid={`results-${kind}`}>
            <h4>{t(`made.${kind}`)}</h4>
            <div className="made-list">
              {results.map((r) => (
                <MadeRow
                  key={r.file.path}
                  file={r.file}
                  title={r.title}
                  about={r.notes > 0 ? t('results.notes', { count: r.notes }) : ''}
                  onOpen={() => (r.versionId ? onVersion(r.versionId) : openFile?.({ path: r.file.path }))}
                />
              ))}
            </div>
          </section>
        ))}
        {notes.length > 0 && (
          <section data-testid="results-noted">
            <h4>{t('annotation.toggle')}</h4>
            <div className="file-notes">
              {notes.map((a) => {
                const pin = pinOf(ws, a)
                return (
                  <button key={a.id} className={`file-note${pin.done ? ' done' : ''}`} data-testid="results-note" onClick={() => onNote(a)}>
                    <span className="note-number">{pin.number}</span>
                    <span>
                      {a.text}
                      <span className="hint">{[annotationPlace(ws, a.on, t), pin.done && t('task.status.done')].filter(Boolean).join(' · ')}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
        )}
      </div>
      <div className="drawer-say">
        <textarea
          data-testid="results-say"
          value={text}
          placeholder={t('results.say')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            say()
          }}
        />
        <button className="primary" data-testid="results-send" disabled={!text.trim()} onClick={say}>
          {t('annotation.send')}
        </button>
      </div>
    </aside>
  )
}
