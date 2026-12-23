import { Fragment, type JSX } from 'react'
import { Check, Plus, X } from 'lucide-react'
import type { Translate } from '../i18n.js'
import { isAsking, isAway, isOpen, railOf, type Workspace, type WorkspaceAction } from '../app/workspace.js'
import { Avatar } from './Avatar.js'

const GROUP = { actor: 'rail.group.actors' } as const

interface Props {
  ws: Workspace
  dispatch(action: WorkspaceAction): void
  t: Translate
  playing: boolean
  onAdd(): void
}

export function Rail({ ws, dispatch, t, playing, onAdd }: Props): JSX.Element {
  const agents = railOf(ws)
  let lastGroup = ''
  return (
    <nav className="rail" data-testid="rail">
      <div className="rail-top">
        <button className="avatar avatar-small avatar-add" data-testid="add-agent" title={t('agent.add')} onClick={onAdd}>
          <Plus />
        </button>
      </div>
      <div className="rail-list">
        {agents.map((a) => {
          const group = a.boundEntityId === undefined ? 'rail.group.crew' : GROUP[a.template as keyof typeof GROUP] ?? 'rail.group.crew'
          const header = group !== lastGroup
          lastGroup = group
          const tasks = ws.tasks.filter((k) => k.agentId === a.id && isOpen(k))
          const working = tasks.filter((k) => k.status === 'in_progress').length
          const queued = tasks.length - working
          const jobs = ws.messages.filter((m) => m.agentId === a.id && m.job).length
          const unread = a.template === 'director' ? ws.notifications.length : 0
          const away = isAway(ws, a)
          const asking = isAsking(ws, a.id)
          const selected = ws.ui.selectedAgentId === a.id
          // Told once everything the agent had to do has ended, until the user opens it.
          const finished = !selected && tasks.length === 0 && jobs === 0 ? ws.ui.finished[a.id] : undefined
          return (
            <Fragment key={a.id}>
              {header && <span className="rail-group">{t(group)}</span>}
              <button
                className={`rail-agent${selected ? ' on' : ''}${away ? ' away' : ''}`}
                data-testid={`rail-${a.id}`}
                title={[
                  a.name,
                  t(`template.${a.template}`),
                  t(`agent.addedBy.${a.addedBy}`),
                  ...(away ? [t('rail.away')] : []),
                  ...(working > 0 ? [t('rail.working')] : []),
                  ...(queued > 0 ? [t('rail.queued', { count: queued })] : []),
                  ...(jobs > 0 ? [t('rail.jobs', { count: jobs })] : []),
                  ...(asking ? [t('rail.asking')] : []),
                  ...(finished ? [t(`rail.${finished}`)] : []),
                ].join(' · ')}
                onClick={() => {
                  dispatch({ type: 'selectAgent', agentId: a.id, ...(asking || finished ? { tab: 'chat' as const } : {}) })
                  // The question may be far above the newest message.
                  if (asking) requestAnimationFrame(() => void document.querySelector('.agent-body [data-waiting]')?.scrollIntoView({ block: 'center' }))
                }}
              >
                <span className="rail-face">
                  <Avatar agent={a} />
                  {asking ? (
                    <span className="unread-badge rail-asking">?</span>
                  ) : finished ? (
                    <span className={`rail-asking rail-finished ${finished}`} data-testid="rail-finished">
                      {finished === 'done' ? <Check /> : <X />}
                    </span>
                  ) : (
                    playing && a.boundEntityId !== undefined && !away && <span className="rail-live" />
                  )}
                  {tasks.length > 0 && <span className={`count-badge rail-count${working > 0 ? ' turning' : ''}`}>{tasks.length}</span>}
                  {jobs > 0 && <span className="rail-jobs" data-testid="rail-jobs">{jobs}</span>}
                  {unread > 0 && <span className="unread-badge">{unread}</span>}
                </span>
                <span className={`rail-name${working > 0 ? ' shimmer' : ''}`}>{a.name}</span>
              </button>
            </Fragment>
          )
        })}
      </div>
    </nav>
  )
}
