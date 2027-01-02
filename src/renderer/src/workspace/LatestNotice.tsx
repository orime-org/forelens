import type { JSX } from 'react'
import { X } from 'lucide-react'
import type { Workspace, WorkspaceAction } from '../app/workspace.js'
import type { Translate } from '../i18n.js'

// The newest thing the director tells the user, beside the scenes.
export function LatestNotice({
  ws,
  dispatch,
  t,
  onLook,
}: {
  ws: Workspace
  dispatch(action: WorkspaceAction): void
  t: Translate
  onLook(note: Workspace['notifications'][number]): void
}): JSX.Element | null {
  const note = ws.notifications.at(-1)
  if (!note) return null
  return (
    <div className="notice" data-testid="notice">
      <span className="notice-text" title={note.text}>
        <b>{t('notification.speaker', { name: t('notification.director') })}</b> {note.text}
        {ws.notifications.length > 1 && ` ${t('notification.more', { count: ws.notifications.length - 1 })}`}
      </span>
      <button className="look" data-testid="notice-look" onClick={() => onLook(note)}>
        {t('notification.look')}
      </button>
      <button className="icon-button" data-testid="notice-dismiss" onClick={() => dispatch({ type: 'dismissNotification' })}>
        <X />
      </button>
    </div>
  )
}
