import { useState, type JSX } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { Translate } from '../i18n.js'

// The agent's thinking above its reply, folded: until it writes or uses a tool it says it is thinking, after that how
// long it thought; opened, it shows what the agent thought.
export function ThinkingFold({ t, text, ms, running }: { t: Translate; text: string; ms?: number; running: boolean }): JSX.Element {
  const [open, setOpen] = useState(false)
  const seconds = ms === undefined ? undefined : Math.max(1, Math.round(ms / 1000))
  const label = running
    ? t('chat.thinkingNow')
    : seconds === undefined
      ? t('chat.thinking')
      : t('chat.thinkingFor', { m: Math.floor(seconds / 60), s: seconds % 60 })
  return (
    <div className="thinking-fold" data-testid="thinking-fold">
      <button className="thinking-toggle" aria-expanded={open} disabled={!text} onClick={() => setOpen(!open)}>
        {text && (open ? <ChevronDown /> : <ChevronRight />)}
        <span className={running ? 'shimmer' : ''}>{label}</span>
      </button>
      {open && <div className="thinking-text">{text}</div>}
    </div>
  )
}

const NAMED_TOOLS = [
  'command',
  'writeFile',
  'readFile',
  'web',
  'plan',
  'assign',
  'passOn',
  'crew',
  'stopWork',
  'background',
  'check',
  'apart',
  'review',
  'record',
  'shoot',
  'render',
  'generate',
  'library',
  'place',
  'sound',
  'guide',
  'outside',
  'computer',
  'files',
  'limits',
  'reconnect',
]
export const toolText = (t: Translate, tool: string): string => (NAMED_TOOLS.includes(tool) ? t(`chat.tool.${tool}`) : t('chat.tool.running', { tool }))

// What the agent or its background job is doing now.
export function RunLine({ text }: { text: string }): JSX.Element {
  return (
    <div className="tool-run-line" data-testid="tool-run-line">
      <span className="shimmer">{text}</span>
    </div>
  )
}
