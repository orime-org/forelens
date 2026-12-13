import type { JSX } from 'react'
import type { Agent } from '../../../shared/workspace/records.js'

// The letter on an avatar: the first character of the agent's name.
export const avatarLetter = (agent: Agent): string => [...agent.name][0] ?? '?'

export function Avatar({ agent, small, className }: { agent: Agent; small?: boolean; className?: string }): JSX.Element {
  const a = agent.avatar
  const color = a.kind === 'image' ? undefined : a.kind === 'emoji' ? a.color : a.value
  return (
    <span className={`avatar${small ? ' avatar-small' : ''}${color ? ` avatar-${color}` : ''} ${className ?? ''}`}>
      {a.kind === 'image' ? <img src={a.url} alt="" /> : a.kind === 'emoji' ? a.value : avatarLetter(agent)}
    </span>
  )
}
