import { useEffect, useRef, useState, type JSX } from 'react'
import { Check, ChevronDown, ChevronRight, Circle, CircleDot } from 'lucide-react'
import type { Step } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'

const ICON = { todo: Circle, in_progress: CircleDot, awaiting_user: CircleDot, done: Check }

// The film's task table, which the director keeps: all the work to the finished film, and how far it is. Folded, it
// says what is going on now.
export function TaskTable({ steps, t }: { steps: Step[]; t: Translate }): JSX.Element | null {
  const [open, setOpen] = useState(true)
  const list = useRef<HTMLOListElement>(null)
  const now = steps.find((s) => s.state === 'awaiting_user') ?? steps.find((s) => s.state === 'in_progress')
  const at = steps.findIndex((s) => s.state !== 'done')
  // A long table opens at the work that is not done yet.
  useEffect(() => {
    const row = list.current?.children[at] as HTMLElement | undefined
    if (row) list.current!.scrollTop = row.offsetTop - row.offsetHeight
  }, [open, at])
  if (steps.length === 0) return null
  return (
    <section className="task-table" data-testid="task-table">
      <button className="task-table-head" aria-expanded={open} onClick={() => setOpen(!open)}>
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
                  {(s.state === 'in_progress' || s.state === 'awaiting_user') && <span className={`task-status-${s.state}`}>{t(`task.status.${s.state}`)}</span>}
                  {s.who}
                </span>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
