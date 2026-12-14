import type { JSX } from 'react'
import type { Agent } from '../../../shared/workspace/records.js'
import { avatarColor, avatarLetter } from '../app/workspace.js'

export function Avatar({ agent, small, className }: { agent: Agent; small?: boolean; className?: string }): JSX.Element {
  const a = agent.avatar
  return (
    <span className={`avatar${small ? ' avatar-small' : ''}${a.kind === 'image' ? '' : ` avatar-${avatarColor(agent)}`} ${className ?? ''}`}>
      {a.kind === 'image' ? <img src={a.url} alt="" /> : a.kind === 'emoji' ? a.value : avatarLetter(agent)}
    </span>
  )
}
