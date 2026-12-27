import { useEffect, useRef, useState, type JSX } from 'react'
import { Check, ChevronDown, ChevronRight, Circle, CircleDot } from 'lucide-react'
import type { Step } from '../../../shared/workspace/records.js'
import { heldBackBy, ROUNDS, WEIGHTS, type ReviewRecord } from '../../../shared/review.js'
import { bridge } from '../bridge.js'
import type { Translate } from '../i18n.js'
import { useFromFolder } from './MadeFiles.js'

// Where this computer keeps whether the user has the table open; folded until they open it.
const OPEN = 'task-table-open'
const ICON = { todo: Circle, in_progress: CircleDot, awaiting_user: CircleDot, done: Check }

// The film's task table, which the director keeps: all the work to the finished film, and how far it is. Folded, it
// says what is going on now. A row that waits for the user is answered above the message box.
export function TaskTable({ root, steps, t }: { root: string | null; steps: Step[]; t: Translate }): JSX.Element | null {
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN) === 'true')
  const list = useRef<HTMLOListElement>(null)
  const now = steps.find((s) => s.state === 'awaiting_user') ?? steps.find((s) => s.state === 'in_progress')
  const waits = steps.findIndex((s) => s.state === 'awaiting_user')
  const at = waits < 0 ? steps.findIndex((s) => s.state !== 'done') : waits
  // A long table opens at what waits for the user, else at the work that is not done yet.
  useEffect(() => {
    const row = list.current?.children[at] as HTMLElement | undefined
    if (row) list.current!.scrollTop = ((row.previousElementSibling as HTMLElement | null) ?? row).offsetTop
  }, [open, at])
  const reviews = useFromFolder(root, bridge.reviews) ?? []
  if (steps.length === 0) return null
  return (
    <section className="task-table" data-testid="task-table">
      <button
        className="task-table-head"
        aria-expanded={open}
        onClick={() => {
          localStorage.setItem(OPEN, String(!open))
          setOpen(!open)
        }}
      >
        <b>{t('table.title')}</b>
        <span>{t('table.progress', { done: steps.filter((s) => s.state === 'done').length, all: steps.length })}</span>
        {!open && now && (
          <span className={`task-table-now task-status-${now.state}`}>
            {t(`task.status.${now.state}`)} · {now.title}
          </span>
        )}
        {open ? <ChevronDown /> : <ChevronRight />}
      </button>
      {open && (
        <ol ref={list}>
          {steps.map((s, i) => {
            const Icon = ICON[s.state]
            return (
              <li key={i} className={`step-${s.state}`} data-testid="step">
                <Icon className={`task-status-${s.state}`} />
                <span>{s.title}</span>
                <span className="hint">
                  {(s.state === 'in_progress' || s.state === 'awaiting_user') && (
                    <span className={`task-status-${s.state}`}>{t(`task.status.${s.state}`)}</span>
                  )}
                  {s.who}
                </span>
              </li>
            )
          })}
          {reviews.length > 0 && (
            <li className="reviews">
              <b>{t('review.title')}</b>
              {reviews.map((r) => (
                <Review key={`${r.stage} ${r.title} ${r.history[0]!.at}`} review={r} t={t} />
              ))}
            </li>
          )}
        </ol>
      )}
    </section>
  )
}

// How one thing was judged by somebody who did not make it: in a line how it stands, and opened every round with what it
// found and what is left.
function Review({ review: r, t }: { review: ReviewRecord; t: Translate }): JSX.Element {
  const open = heldBackBy(r).length
  const noted = r.left.filter((x) => x.weight !== 'minor' && !x.accepted).length - open
  const now = open === 0 ? 'done' : r.rounds >= ROUNDS ? 'awaiting_user' : 'in_progress'
  return (
    <details data-testid="review" open={open > 0}>
      <summary>
        <span>{[t(`review.stage.${r.stage}`), r.title].filter(Boolean).join(' · ')}</span>
        <span className="hint">
          <span className={`task-status-${now}`}>{t(`review.${now}`, { count: open })}</span>
          {noted > 0 && t('review.noted', { count: noted })}
          {t('review.round', { round: r.history.length })}
        </span>
      </summary>
      {r.history.map((h, i) => (
        <p key={h.at} className="hint">
          {t('review.round', { round: i + 1 })}{' '}
          {WEIGHTS.filter((w) => h[w] > 0)
            .map((w) => `${t(`review.weight.${w}`)} ${h[w]}`)
            .join(', ') || t('review.nothing')}
        </p>
      ))}
      {r.left.map((x, i) => (
        <p key={i}>
          <b>{t(x.accepted ? 'review.accepted' : `review.weight.${x.weight}`)}</b> {x.mend}
        </p>
      ))}
    </details>
  )
}
