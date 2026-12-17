import type { JSX } from 'react'
import type { Translate } from '../i18n.js'
import type { Workspace, WorkspaceAction } from '../app/workspace.js'
import { ScriptDocument, type ScriptMark } from '../script/ScriptDocument.js'
import { Dialog } from './Dialog.js'

export function scriptMarks(ws: Workspace, dispatch: (a: WorkspaceAction) => void, after?: () => void): ScriptMark[] {
  return ws.annotations.flatMap((a) => {
    if (a.on.kind !== 'script') return []
    const task = ws.tasks.find((k) => k.id === a.taskId)
    return [
      {
        quote: a.on.quote,
        done: task?.status === 'done',
        onOpen: () => {
          after?.()
          if (task) dispatch({ type: 'selectAgent', agentId: task.agentId, tab: 'tasks' })
        },
      },
    ]
  })
}

export function ScriptDialog({ ws, dispatch, t, onClose, onAnnotate }: { ws: Workspace; dispatch(a: WorkspaceAction): void; t: Translate; onClose(): void; onAnnotate(quote: string, at: { x: number; y: number }): void }): JSX.Element {
  return (
    <Dialog title={t('script.title', { project: ws.project.title })} testId="script-dialog" className="script-dialog" onClose={onClose} footer={<button data-testid="script-close" onClick={onClose}>{t('dialog.close')}</button>}>
      <span className="chip">{t('script.maintainedBy')}</span>
      <ScriptDocument script={ws.script} onChange={(script) => dispatch({ type: 'editScript', script })} onAnnotate={onAnnotate} marks={scriptMarks(ws, dispatch, onClose)} t={t} />
    </Dialog>
  )
}
