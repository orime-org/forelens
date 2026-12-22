import { Fragment, type JSX } from 'react'
import { Plus } from 'lucide-react'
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
  const open = (agentId: string): number => ws.tasks.filter((k) => k.agentId === agentId && isOpen(k)).length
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
          const tasks = open(a.id)
          const unread = a.template === 'director' ? ws.notifications.length : 0
          const away = isAway(ws, a)
          const asking = isAsking(ws, a.id)
          const selected = ws.ui.selectedAgentId === a.id
          return (
            <Fragment key={a.id}>
              {header && <span className="rail-group">{t(group)}</span>}
              <button
                className={`rail-agent${selected ? ' on' : ''}${away ? ' away' : ''}`}
                data-testid={`rail-${a.id}`}
                title={`${a.name} · ${t(`template.${a.template}`)} · ${t(`agent.addedBy.${a.addedBy}`)}${away ? ` · ${t('rail.away')}` : ''}${asking ? ` · ${t('rail.asking')}` : ''}`}
                onClick={() => {
                  dispatch({ type: 'selectAgent', agentId: a.id, ...(asking ? { tab: 'chat' as const } : {}) })
                }}
              >
                <span className="rail-face">
                  <Avatar agent={a} />
                  {asking ? <span className="unread-badge rail-asking">?</span> : playing && a.boundEntityId !== undefined && !away && <span className="rail-live" />}
                  {tasks > 0 && <span className="count-badge rail-count">{tasks}</span>}
                  {unread > 0 && <span className="unread-badge">{unread}</span>}
                </span>
                <span className="rail-name">{a.name}</span>
              </button>
            </Fragment>
          )
        })}
      </div>
    </nav>
  )
}
