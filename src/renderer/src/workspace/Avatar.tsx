import type { JSX } from 'react'
import type { Agent } from '../../../shared/workspace/records.js'
import { avatarColor, avatarLetter } from '../app/workspace.js'

export function Avatar({ agent, small, className }: { agent: Pick<Agent, 'name' | 'avatar'>; small?: boolean; className?: string }): JSX.Element {
  const a = agent.avatar
  const color = avatarColor(agent)
  return (
    <span className={`avatar${small ? ' avatar-small' : ''}${color ? ` avatar-${color}` : ''} ${className ?? ''}`}>
      {a.kind === 'image' ? <img src={a.url} alt="" /> : a.kind === 'emoji' ? <span className="avatar-emoji">{a.value}</span> : avatarLetter(agent)}
    </span>
  )
}
