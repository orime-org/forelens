import { useEffect, useRef, useState, type JSX } from 'react'
import { ArrowUp, Check, ChevronDown, ChevronRight, Circle, CircleDot } from 'lucide-react'
import { viewedAs } from '../../../shared/made-files.js'
import { fileAddress } from '../../../shared/workspace/pictures.js'
import type { Step } from '../../../shared/workspace/records.js'
import { FileChip } from '../app/files.js'
import type { Translate } from '../i18n.js'
import { madeName, useOpenLink } from './MadeFiles.js'

// Where this computer keeps whether the user has the table open; folded until they open it.
const OPEN = 'task-table-open'
const ICON = { todo: Circle, in_progress: CircleDot, awaiting_user: CircleDot, done: Check }

// The film's task table, which the director keeps: all the work to the finished film, and how far it is. Folded, it
// says what is going on now. A row that waits for the user is answered on the row, unless the director is asking them
// something at the moment (`asking`): that comes first.
export function TaskTable({ steps, asking, t, onAnswer }: { steps: Step[]; asking: boolean; t: Translate; onAnswer(title: string, change?: string): void }): JSX.Element | null {
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN) === 'true')
  const list = useRef<HTMLOListElement>(null)
  const now = steps.find((s) => s.state === 'awaiting_user') ?? steps.find((s) => s.state === 'in_progress')
  const waits = steps.findIndex((s) => s.state === 'awaiting_user')
  const at = waits < 0 ? steps.findIndex((s) => s.state !== 'done') : waits
  // A long table opens at what waits for the user, else at the work that is not done yet.
  useEffect(() => {
    const row = list.current?.children[at] as HTMLElement | undefined
    if (row) list.current!.scrollTop = (row.previousElementSibling as HTMLElement | null ?? row).offsetTop
  }, [open, at])
  if (steps.length === 0) return null
  return (
    <section className="task-table" data-testid="task-table">
      <button className="task-table-head" aria-expanded={open} onClick={() => {
        localStorage.setItem(OPEN, String(!open))
        setOpen(!open)
      }}>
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
                <span>
                  {s.title}
                  {s.state === 'awaiting_user' && <Waiting step={s} asking={asking} t={t} onAnswer={(change) => onAnswer(s.title, change)} />}
                </span>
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

// What the user looks at to agree to a row, and their answer.
function Waiting({ step, asking, t, onAnswer }: { step: Step; asking: boolean; t: Translate; onAnswer(change?: string): void }): JSX.Element {
  const [change, setChange] = useState('')
  const [problem, open] = useOpenLink()
  return (
    <span className="step-waiting">
      {step.files && (
        <span className="step-files">
          {step.files.map((path) => {
            const kind = viewedAs(path)
            return <FileChip key={path} file={{ id: path, name: madeName(t, path), kind: !kind || kind === 'text' ? 'file' : kind, url: fileAddress(path) }} onOpen={() => open(path.split('/').map(encodeURIComponent).join('/'))} />
          })}
        </span>
      )}
      {problem && <span className="hint">{t(problem)}</span>}
      {!asking && (
        <form
          className="ask-other"
          onSubmit={(e) => {
            e.preventDefault()
            if (change.trim()) onAnswer(change.trim())
          }}
        >
          <button type="button" className="primary" data-testid="step-agree" onClick={() => onAnswer()}>
            {t('table.agree')}
          </button>
          <input data-testid="step-change" value={change} placeholder={t('table.change')} onChange={(e) => setChange(e.target.value)} />
          <button className="icon-button" data-testid="step-send" title={t('ask.send')} disabled={!change.trim()}>
            <ArrowUp />
          </button>
        </form>
      )}
    </span>
  )
}
