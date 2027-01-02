import { useEffect, useRef, useState, type JSX } from 'react'
import { Check, ChevronDown, ChevronRight, Circle, CircleDot, ScanSearch, X } from 'lucide-react'
import type { Step } from '../../../shared/workspace/records.js'
import { byKey, heldBackBy, ROUNDS, WEIGHTS, type ReviewRecord } from '../../../shared/review.js'
import { bridge } from '../bridge.js'
import type { Translate } from '../i18n.js'
import { useFromFolder } from './MadeFiles.js'

// Where this computer keeps whether the user has the table open; folded until they open it.
const OPEN = 'task-table-open'
const ICON = { todo: Circle, in_progress: CircleDot, checking: ScanSearch, awaiting_user: CircleDot, done: Check }

// The film's task table, which the director keeps: all the work to the finished film, and how far it is. Folded, it
// says what is going on now. A row that waits for the user leads to the chat, where it is answered above the message box.
export function TaskTable({ root, steps, t, onAnswer }: { root: string | null; steps: Step[]; t: Translate; onAnswer(): void }): JSX.Element | null {
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN) === 'true')
  const list = useRef<HTMLOListElement>(null)
  const now = steps.find((s) => s.state === 'awaiting_user') ?? steps.find((s) => s.state === 'in_progress' || s.state === 'checking')
  const waits = steps.findIndex((s) => s.state === 'awaiting_user')
  const at = waits < 0 ? steps.findIndex((s) => s.state !== 'done') : waits
  // A long table opens at what waits for the user, else at the work that is not done yet.
  useEffect(() => {
    const row = list.current?.children[at] as HTMLElement | undefined
    if (row) list.current!.scrollTop = ((row.previousElementSibling as HTMLElement | null) ?? row).offsetTop
  }, [open, at])
  // A row that passed says so itself.
  const reviews = (useFromFolder(root, bridge.reviews) ?? []).filter((r) => r.stage !== 'work' || r.left.length > 0)
  const points = useFromFolder(root, bridge.points) ?? []
  const [forgotten, setForgotten] = useState<string[]>([])
  const wanted = points.filter((p) => !forgotten.includes(p.id))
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
                  {(s.state === 'in_progress' || s.state === 'checking') && <span className={`task-status-${s.state}`}>{t(`task.status.${s.state}`)}</span>}
                  {s.checked && <span className="task-status-checked">{t('task.status.checked')}</span>}
                  {s.state === 'awaiting_user' && <ToAnswer t={t} onClick={onAnswer} />}
                  {s.who}
                </span>
              </li>
            )
          })}
          {wanted.length > 0 && (
            <li className="reviews points" data-testid="points">
              <b>{t('points.title')}</b>
              <span className="hint">{t('points.about')}</span>
              {wanted.map((p) => (
                <p key={p.id}>
                  <span>{p.must}</span>
                  <button
                    className="icon-button"
                    title={t('points.forget')}
                    onClick={() => {
                      setForgotten([...forgotten, p.id])
                      void bridge.forgetPoint(root!, p.id)
                    }}
                  >
                    <X />
                  </button>
                </p>
              ))}
            </li>
          )}
          {reviews.length > 0 && (
            <li className="reviews">
              <b>{t('review.title')}</b>
              {reviews.map((r) => (
                <Review key={`${r.stage} ${r.title} ${r.by} ${r.history[0]!.at}`} review={r} t={t} />
              ))}
            </li>
          )}
        </ol>
      )}
    </section>
  )
}

// What waits for the user says so, and leads to where it is answered.
export function ToAnswer({ t, onClick }: { t: Translate; onClick(): void }): JSX.Element {
  return (
    <button
      className="to-answer task-status-awaiting_user"
      data-testid="to-answer"
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
    >
      {t('task.status.awaiting_user')}
      <ChevronRight />
    </button>
  )
}

// How one thing was judged by somebody who did not make it: in a line how it stands, and opened every round with what it
// found and what is left.
function Review({ review: r, t }: { review: ReviewRecord; t: Translate }): JSX.Element {
  const open = heldBackBy(r).length
  const noted = r.left.filter((x) => x.weight !== 'minor' && !x.accepted).length - open
  // What an actor found about themself is the director's to decide after that many rounds, not the user's.
  const now = open === 0 || (r.by && r.rounds >= ROUNDS) ? 'done' : r.rounds >= ROUNDS ? 'awaiting_user' : 'in_progress'
  return (
    <details data-testid="review" open={open > 0}>
      <summary>
        <span>
          {[t(`review.stage.${r.stage}`), r.title, r.by && !byKey(r.by) && r.by !== r.title && r.by, r.by && t(`review.own${byKey(r.by)}`)]
            .filter(Boolean)
            .join(' · ')}
        </span>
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
          <b>{t(x.accepted ? 'review.accepted' : `review.weight.${x.weight}`)}</b> {x.mend}{' '}
          {x.disputed && <span className="hint">{t('review.disputed', x.disputed)}</span>}
        </p>
      ))}
      {r.settled.map((x) => (
        <p key={x.what}>
          <b>{t('review.settled')}</b> {x.what} <span className="hint">{t('review.settledWhy', { why: x.why, found: x.found })}</span>
        </p>
      ))}
      {r.proposals.map((p) => (
        <p key={p.id}>
          <b>{t('review.proposal')}</b> {p.what}{' '}
          <span className="hint">
            {p.taken === undefined ? t('review.unanswered') : `${t(p.taken ? 'review.taken' : 'review.notTaken')}${p.why ? `: ${p.why}` : ''}`}
          </span>
        </p>
      ))}
    </details>
  )
}
