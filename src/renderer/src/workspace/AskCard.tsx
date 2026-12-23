import { useState, type JSX, type ReactNode } from 'react'
import { ArrowUp, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import type { Answer, AskUser } from '../../../shared/ask-user.js'
import type { ChatMessage } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'

export type Asked = ChatMessage & { ask: NonNullable<ChatMessage['ask']> }
type Question = AskUser['questions'][number]
interface Given {
  selected: string[]
  other: string
  done: boolean
}
const NOTHING: Given = { selected: [], other: '', done: false }
const isEmpty = (g: Given): boolean => g.selected.length === 0 && !g.other.trim()

// The questions an agent waits on, above the message box, one at a time: answering one brings up the next. The answers
// to one card go out together, once its last question is answered or skipped.
export function AskCard({ t, asks, markdown, onAnswer }: { t: Translate; asks: Asked[]; markdown(text: string): ReactNode; onAnswer(message: Asked, answers: Answer): void }): JSX.Element | null {
  const [given, setGiven] = useState<Record<string, Given>>({})
  // The question the user went to with the arrows.
  const [at, setAt] = useState<string | null>(null)
  const steps = asks.flatMap((message) => message.ask.card.questions.map((question, index) => ({ key: `${message.ask.callId}/${index}`, message, question, index })))
  const step = steps.find((s) => s.key === at) ?? steps.find((s) => !given[s.key]?.done) ?? steps[0]
  if (!step) return null
  const { key, message, question } = step
  const now = given[key] ?? NOTHING
  const place = steps.indexOf(step)
  const card = steps.filter((s) => s.message === message)
  const others = card.filter((s) => s !== step).map((s) => given[s.key] ?? NOTHING)
  const settle = (g: Omit<Given, 'done'>): void => {
    const all = { ...given, [key]: { ...g, done: true } }
    setGiven(all)
    setAt(null)
    if (!card.every((s) => all[s.key]?.done)) return
    onAnswer(message, card.flatMap(({ key: k, index }) => (isEmpty(all[k]!) ? [] : [{ index, selected: all[k]!.selected, ...(all[k]!.other.trim() ? { other: all[k]!.other.trim() } : {}) }])))
  }
  const pick = (label: string, clicks: number): void => {
    if (question.multiSelect) setGiven({ ...given, [key]: { ...now, selected: now.selected.includes(label) ? now.selected.filter((l) => l !== label) : [...now.selected, label] } })
    // The second click of a double click lands on the next question, which may spend money.
    else if (clicks < 2) settle({ ...now, selected: [label] })
  }
  return (
    <form
      className="ask-card"
      data-testid="ask-card"
      onSubmit={(e) => {
        e.preventDefault()
        if (!isEmpty(now)) settle(now)
      }}
    >
      <div className="ask-head">
        <b>{question.header}</b>
        {steps.length > 1 && (
          <>
            <button type="button" className="icon-button" data-testid="ask-previous" title={t('ask.previous')} disabled={place === 0} onClick={() => setAt(steps[place - 1]!.key)}>
              <ChevronLeft />
            </button>
            <span className="hint" data-testid="ask-place">
              {place + 1} / {steps.length}
            </span>
            <button type="button" className="icon-button" data-testid="ask-next" title={t('ask.next')} disabled={place === steps.length - 1} onClick={() => setAt(steps[place + 1]!.key)}>
              <ChevronRight />
            </button>
          </>
        )}
      </div>
      <span>{question.question}</span>
      {question.detail && (
        <div key={key} className="ask-detail markdown" data-testid="ask-detail">
          {markdown(question.detail)}
        </div>
      )}
      <div className="ask-options">
        {question.options.map((o) => (
          <button key={o.label} type="button" className={now.selected.includes(o.label) ? 'on' : ''} title={o.description} onClick={(e) => pick(o.label, e.detail)}>
            {o.label}
          </button>
        ))}
        {/* Not where it would leave the whole card without an answer. */}
        {others.some((g) => !g.done || !isEmpty(g)) && (
          <button type="button" className="ask-skip" data-testid="ask-skip" onClick={() => settle(NOTHING)}>
            {t('ask.skip')}
          </button>
        )}
      </div>
      <div className="ask-other">
        <input value={now.other} placeholder={t('ask.other')} onChange={(e) => setGiven({ ...given, [key]: { ...now, other: e.target.value } })} />
        <button className="icon-button" data-testid="ask-send" title={t('ask.send')} disabled={isEmpty(now)}>
          <ArrowUp />
        </button>
      </div>
    </form>
  )
}

// A question in the chat: one line with its answer, which opens onto all of it.
export function AskedLine({ t, question, answers, index, markdown }: { t: Translate; question: Question; answers: Answer | undefined; index: number; markdown(text: string): ReactNode }): JSX.Element {
  const [open, setOpen] = useState(false)
  const own = answers?.find((a) => a.index === index)
  const answer = !answers ? t('ask.waiting') : own ? [...own.selected, ...(own.other ? [own.other] : [])].join(' · ') : t('ask.skipped')
  return (
    <div className="asked" data-testid="asked">
      <button className="thinking-toggle asked-line" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <ChevronDown /> : <ChevronRight />}
        <span className="asked-question">{question.question}</span>
        <span className={answers ? 'asked-answer' : 'asked-answer asked-waiting'}>{answer}</span>
      </button>
      {open && (
        <div className="asked-all markdown">
          <p>{question.question}</p>
          {question.detail && markdown(question.detail)}
          {own && <p>→ {answer}</p>}
        </div>
      )}
    </div>
  )
}
