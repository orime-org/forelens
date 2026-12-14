import type { JSX } from 'react'
import type { Translate } from '../i18n.js'
import { isOpen, railOf, type Workspace, type WorkspaceAction } from '../app/workspace.js'
import { Avatar } from './Avatar.js'

const GROUP = { location: 'rail.group.locations', actor: 'rail.group.actors', prop: 'rail.group.props', camera: 'rail.group.cameras' } as const

interface Props {
  ws: Workspace
  dispatch(action: WorkspaceAction): void
  t: Translate
  playing: boolean
  onAdd(): void
  onOpenScript(): void
}

export function Rail({ ws, dispatch, t, playing, onAdd, onOpenScript }: Props): JSX.Element {
  const agents = railOf(ws)
  const open = (agentId: string): number => ws.tasks.filter((k) => k.agentId === agentId && isOpen(k)).length
  let lastGroup = ''
  return (
    <nav className="rail" data-testid="rail">
      <div className="rail-top">
        <button className="avatar avatar-add" data-testid="add-agent" title={t('agent.add')} onClick={onAdd}>
          +
        </button>
      </div>
      <div className="rail-list">
        {agents.map((a) => {
          const group = a.boundEntityId === undefined ? 'rail.group.crew' : GROUP[a.template as keyof typeof GROUP] ?? 'rail.group.crew'
          const header = group !== lastGroup
          lastGroup = group
          const tasks = open(a.id)
          const unread = a.template === 'director' ? ws.notifications.length : 0
          const selected = ws.ui.selectedAgentId === a.id
          return (
            <div key={a.id} className="rail-item">
              {header && <span className="rail-group">{t(group)}</span>}
              <button
                className={`rail-agent${selected ? ' on' : ''}`}
                data-testid={`rail-${a.id}`}
                title={`${a.name} · ${t(`template.${a.template}`)} · ${t(`agent.addedBy.${a.addedBy}`)}`}
                onClick={() => {
                  dispatch({ type: 'selectAgent', agentId: a.id })
                  if (a.template === 'writer') onOpenScript()
                }}
              >
                <Avatar agent={a} />
                {playing && a.boundEntityId !== undefined && <span className="rail-live" />}
                {tasks > 0 && <span className="count-badge rail-count">{tasks}</span>}
                {unread > 0 && <span className="unread-badge">{unread}</span>}
              </button>
              {a.addedBy !== 'director' && <span className="rail-by">{t(`agent.addedBy.${a.addedBy}`)}</span>}
            </div>
          )
        })}
      </div>
    </nav>
  )
}
