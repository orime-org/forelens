import { useRef, type JSX } from 'react'
import { Pencil } from 'lucide-react'
import type { AVATAR_COLORS, Agent } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import { Avatar } from '../workspace/Avatar.js'

type AvatarValue = Agent['avatar']
type AvatarColor = (typeof AVATAR_COLORS)[number]

// The emoji an agent's avatar can be picked from, in grid order; the same set breatic offers.
export const AGENT_EMOJIS = [
  '🎬',
  '🎞️',
  '🎥',
  '📽️',
  '🎭',
  '🎨',
  '🖌️',
  '✏️',
  '📝',
  '📖',
  '🎤',
  '🎧',
  '🎵',
  '🎹',
  '📷',
  '💡',
  '🌟',
  '🔥',
  '🌈',
  '🌙',
  '🌊',
  '🌸',
  '🍀',
  '🦊',
  '🐱',
  '🐼',
  '🦉',
  '🐙',
  '🤖',
  '👾',
  '🚀',
  '🧠',
] as const

// An emoji from the grid other than the one shown now.
export const randomEmoji = (current: string | undefined, pick: () => number = Math.random): string => {
  const others = AGENT_EMOJIS.filter((e) => e !== current)
  return others[Math.floor(pick() * others.length)] ?? AGENT_EMOJIS[0]
}

// The colour the default avatar and an emoji are drawn on.
export const colorOf = (avatar: AvatarValue): AvatarColor => (avatar.kind === 'color' ? avatar.value : avatar.kind === 'emoji' ? avatar.color : 'blue')

interface Props {
  agent: Pick<Agent, 'name' | 'avatar'>
  t: Translate
  onChange(avatar: AvatarValue): void
}

// The avatar as a button that opens the emoji grid, a random emoji, an uploaded picture or the default back.
export function AvatarPicker({ agent, t, onChange }: Props): JSX.Element {
  const menu = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const avatar = agent.avatar
  const color = colorOf(avatar)
  const current = avatar.kind === 'emoji' ? avatar.value : undefined
  const choose = (next: AvatarValue): void => {
    menu.current?.hidePopover()
    onChange(next)
  }
  return (
    <>
      <button className="avatar-change" data-testid="avatar-change" popoverTarget="avatar-picker">
        <Avatar agent={agent} />
        <span className="avatar-change-words">{t('agent.avatarChange')}</span>
        <span className="avatar-change-pencil">
          <Pencil />
        </span>
      </button>
      <div ref={menu} id="avatar-picker" popover="auto" className="menu avatar-picker" data-testid="avatar-picker">
        <span className="menu-caption">{t('agent.avatarPickEmoji')}</span>
        <div className="emoji-grid">
          {AGENT_EMOJIS.map((e) => (
            <button
              key={e}
              data-testid="avatar-emoji"
              data-emoji={e}
              className={current === e ? 'on' : ''}
              onClick={() => choose({ kind: 'emoji', value: e, color })}
            >
              {e}
            </button>
          ))}
        </div>
        <button data-testid="avatar-random" onClick={() => choose({ kind: 'emoji', value: randomEmoji(current), color })}>
          {t('agent.avatarRandom')}
        </button>
        <button data-testid="avatar-upload" onClick={() => file.current?.click()}>
          {t('agent.avatarImage')}
        </button>
        <button data-testid="avatar-reset" onClick={() => choose({ kind: 'color', value: color })}>
          {t('agent.avatarReset')}
        </button>
      </div>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => e.target.files?.[0] && choose({ kind: 'image', url: URL.createObjectURL(e.target.files[0]) })}
      />
    </>
  )
}
