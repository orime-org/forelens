import { useState, type JSX, type ReactNode } from 'react'
import type { Answer, AskUser } from '../../../shared/ask-user.js'
import type { Translate } from '../i18n.js'

// The card of questions an agent asked with its ask_user tool: the user picks options or writes their own answer on
// each question, then sends; once answered the card shows what was picked.
export function AskCard({ t, card, answers, markdown, onAnswer }: { t: Translate; card: AskUser; answers?: Answer; markdown(text: string): ReactNode; onAnswer(answers: Answer): void }): JSX.Element {
  const [picked, setPicked] = useState<string[][]>(() => card.questions.map(() => []))
  const [other, setOther] = useState<string[]>(() => card.questions.map(() => ''))
  const done = answers !== undefined
  const toggle = (q: number, label: string, multi: boolean): void =>
    setPicked(picked.map((list, i) => (i !== q ? list : list.includes(label) ? list.filter((l) => l !== label) : multi ? [...list, label] : [label])))
  const send = (): void =>
    onAnswer(card.questions.flatMap((_, i) => (picked[i]!.length > 0 || other[i]!.trim() ? [{ index: i, selected: picked[i]!, ...(other[i]!.trim() ? { other: other[i]!.trim() } : {}) }] : [])))
  return (
    <div className="ask-card" data-testid="ask-card" data-waiting={answers ? undefined : true}>
      {card.questions.map((q, i) => {
        const given = answers?.find((a) => a.index === i)
        return (
          <div key={i} className="ask-question">
            <b>
              {i + 1}. {q.header}
            </b>
            <span>{q.question}</span>
            {q.detail && <div className="ask-detail markdown" data-testid="ask-detail">{markdown(q.detail)}</div>}
            <div className="ask-options">
              {q.options.map((o) => {
                const on = done ? (given?.selected.includes(o.label) ?? false) : picked[i]!.includes(o.label)
                return (
                  <button key={o.label} className={on ? 'on' : ''} disabled={done} title={o.description} onClick={() => toggle(i, o.label, q.multiSelect)}>
                    {o.label}
                  </button>
                )
              })}
            </div>
            {done ? given?.other && <span className="hint">{given.other}</span> : <input value={other[i]} placeholder={t('ask.other')} onChange={(e) => setOther(other.map((v, k) => (k === i ? e.target.value : v)))} />}
          </div>
        )
      })}
      {done ? <span className="hint">{t('ask.answered')}</span> : (
        <button className="primary" data-testid="ask-send" disabled={picked.every((p) => p.length === 0) && other.every((o) => !o.trim())} onClick={send}>
          {t('ask.send')}
        </button>
      )}
    </div>
  )
}
