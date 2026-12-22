import type { JSX } from 'react'
import type { Translate } from '../i18n.js'
import type { Workspace, WorkspaceAction } from '../app/workspace.js'
import { ScriptDocument, type ScriptMark } from './ScriptDocument.js'

export function scriptMarks(ws: Workspace, dispatch: (a: WorkspaceAction) => void): ScriptMark[] {
  return ws.annotations.flatMap((a) => {
    if (a.on.kind !== 'script') return []
    const task = ws.tasks.find((k) => k.id === a.taskId)
    return [
      {
        quote: a.on.quote,
        done: task?.status === 'done',
        onOpen: () => {
          if (task) dispatch({ type: 'selectAgent', agentId: task.agentId, tab: 'tasks' })
        },
      },
    ]
  })
}

// The script across the main area, like an agent's page.
export function ScriptView({ ws, dispatch, t, onClose, onAnnotate }: { ws: Workspace; dispatch(a: WorkspaceAction): void; t: Translate; onClose(): void; onAnnotate(quote: string, at: { x: number; y: number }): void }): JSX.Element {
  return (
    <>
      <div className="page-bar">
        <b>{t('script.title', { project: ws.project.title })}</b>
        <span className="hint">{t('script.maintainedBy')}</span>
        <span className="sp" />
        <button data-testid="script-close" onClick={onClose}>
          {t('dialog.close')}
        </button>
      </div>
      <div className="script-view" data-testid="script-view">
        <ScriptDocument script={ws.script} onChange={(script) => dispatch({ type: 'editScript', script })} onAnnotate={onAnnotate} marks={scriptMarks(ws, dispatch)} t={t} />
      </div>
    </>
  )
}
