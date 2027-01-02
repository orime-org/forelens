import { useState, type JSX, type ReactNode } from 'react'
import { ArrowUp, ChevronDown, ChevronLeft, ChevronRight, FileText, Play } from 'lucide-react'
import type { Answer, AskUser } from '../../../shared/ask-user.js'
import { viewedAs } from '../../../shared/made-files.js'
import { fileAddress } from '../../../shared/workspace/pictures.js'
import type { ChatMessage, Shown, Step } from '../../../shared/workspace/records.js'
import { FileChip } from '../app/files.js'
import type { Translate } from '../i18n.js'
import { madeName } from '../app/made-name.js'
import { Dialog } from '../dialogs/Dialog.js'
import { StyleGallery, stylePicture } from '../library/StyleGallery.js'
import { useOpenLink } from './MadeFiles.js'

export type Asked = ChatMessage & { ask: NonNullable<ChatMessage['ask']> }
type Question = AskUser['questions'][number]
interface Given {
  selected: string[]
  other: string
  done: boolean
}
const NOTHING: Given = { selected: [], other: '', done: false }
const isEmpty = (g: Given): boolean => g.selected.length === 0 && !g.other.trim()

// Which one of several is shown, and the way to the others.
function Places({ t, place, count, onGo }: { t: Translate; place: number; count: number; onGo(to: number): void }): JSX.Element | null {
  if (count < 2) return null
  return (
    <>
      <button type="button" className="icon-button" data-testid="ask-previous" title={t('ask.previous')} disabled={place === 0} onClick={() => onGo(place - 1)}>
        <ChevronLeft />
      </button>
      <span className="hint" data-testid="ask-place">
        {place + 1} / {count}
      </span>
      <button type="button" className="icon-button" data-testid="ask-next" title={t('ask.next')} disabled={place === count - 1} onClick={() => onGo(place + 1)}>
        <ChevronRight />
      </button>
    </>
  )
}

// The files a card is about, or that were made just before it: each opens in ForeLens.
function ToSee({ t, files, onOpen }: { t: Translate; files: string[]; onOpen(href: string): void }): JSX.Element | null {
  if (files.length === 0) return null
  return (
    <div className="agree-files">
      {files.map((path) => {
        const kind = viewedAs(path)
        return (
          <FileChip
            key={path}
            file={{ id: path, name: madeName(t, path), kind: !kind || kind === 'text' || kind === 'page' ? 'file' : kind, url: fileAddress(path) }}
            onOpen={() => onOpen(path.split('/').map(encodeURIComponent).join('/'))}
          />
        )
      })}
    </div>
  )
}

// The questions an agent waits on, above the message box, one at a time: answering one brings up the next. The answers
// to one card go out together, once its last question is answered or skipped.
export function AskCard({
  t,
  asks,
  pages,
  markdown,
  onAnswer,
}: {
  t: Translate
  asks: Asked[]
  // What the agent wrote for the user to read since they last spoke: the chat stands still at the question, and what it has to say about them comes after.
  pages: string[]
  markdown(text: string): ReactNode
  onAnswer(message: Asked, answers: Answer): void
}): JSX.Element | null {
  const [given, setGiven] = useState<Record<string, Given>>({})
  // The question the user went to with the arrows.
  const [at, setAt] = useState<string | null>(null)
  const [styles, setStyles] = useState(false)
  const [problem, open] = useOpenLink()
  const steps = asks.flatMap((message) =>
    message.ask.card.questions.map((question, index) => ({ key: `${message.ask.callId}/${index}`, message, question, index })),
  )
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
    onAnswer(
      message,
      card.flatMap(({ key: k, index }) =>
        isEmpty(all[k]!) ? [] : [{ index, selected: all[k]!.selected, ...(all[k]!.other.trim() ? { other: all[k]!.other.trim() } : {}) }],
      ),
    )
  }
  const pick = (label: string, clicks: number): void => {
    if (question.multiSelect)
      setGiven({ ...given, [key]: { ...now, selected: now.selected.includes(label) ? now.selected.filter((l) => l !== label) : [...now.selected, label] } })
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
        <Places t={t} place={place} count={steps.length} onGo={(to) => setAt(steps[to]!.key)} />
      </div>
      <ToSee t={t} files={pages} onOpen={open} />
      <span>{question.question}</span>
      {question.detail && (
        <div key={key} className="ask-detail markdown" data-testid="ask-detail">
          {markdown(question.detail)}
        </div>
      )}
      <div className="ask-options">
        {question.options.map((o) => {
          const picture = o.style && stylePicture(o.style)
          if (o.picture)
            return (
              <div key={o.label} className="ask-way">
                {/* The picture opens large; the words under it are the answer. */}
                <button
                  type="button"
                  className="ask-see"
                  data-testid="ask-see"
                  title={t('ask.see')}
                  onClick={() => open(o.picture!.split('/').map(encodeURIComponent).join('/'), o.label)}
                >
                  <img src={fileAddress(o.picture)} alt="" />
                </button>
                <button type="button" className={now.selected.includes(o.label) ? 'on' : ''} title={o.description} onClick={(e) => pick(o.label, e.detail)}>
                  {o.label}
                </button>
              </div>
            )
          return (
            <button
              key={o.label}
              type="button"
              className={`${picture ? 'ask-pictured' : ''}${now.selected.includes(o.label) ? ' on' : ''}`}
              title={o.description}
              onClick={(e) => pick(o.label, e.detail)}
            >
              {picture && <img src={picture} alt="" />}
              {o.label}
            </button>
          )
        })}
        {question.options.some((o) => o.style) && (
          <button type="button" data-testid="ask-styles" onClick={() => setStyles(true)}>
            {t('style.all')}
          </button>
        )}
        {/* Not where it would leave the whole card without an answer. */}
        {others.some((g) => !g.done || !isEmpty(g)) && (
          <button type="button" className="ask-skip" data-testid="ask-skip" onClick={() => settle(NOTHING)}>
            {t('ask.skip')}
          </button>
        )}
      </div>
      {problem && <span className="hint">{t(problem)}</span>}
      <div className="ask-other">
        <input value={now.other} placeholder={t('ask.other')} onChange={(e) => setGiven({ ...given, [key]: { ...now, other: e.target.value } })} />
        <button className="icon-button" data-testid="ask-send" title={t('ask.send')} disabled={isEmpty(now)}>
          <ArrowUp />
        </button>
      </div>
      {styles && (
        <Dialog title={t('assets.styles')} testId="styles-dialog" className="styles-dialog" onClose={() => setStyles(false)}>
          <StyleGallery
            t={t}
            onAsk={(text, use) => {
              setStyles(false)
              settle({ selected: [], other: use ?? text })
            }}
          />
        </Dialog>
      )}
    </form>
  )
}

// The rows of the task table that wait for the user, in the same place, one at a time: what to look at, and their answer.
export function AgreeCard({
  t,
  steps,
  shownOf,
  onSee,
  onAnswer,
}: {
  t: Translate
  steps: Step[]
  shownOf(step: Step): Shown[]
  onSee(what: Shown): void
  // `change` is empty when it is turned down without a word.
  onAnswer(title: string, change?: string): void
}): JSX.Element | null {
  const [changes, setChanges] = useState<Record<string, string>>({})
  const [at, setAt] = useState<string | null>(null)
  const [problem, open] = useOpenLink()
  const step = steps.find((s) => s.title === at) ?? steps[0]
  if (!step) return null
  const { title, files = [] } = step
  const change = changes[title] ?? ''
  const shown = shownOf(step)
  const refuse = (): void => {
    setChanges({ ...changes, [title]: '' })
    onAnswer(title, change.trim())
  }
  return (
    <form
      className="ask-card"
      data-testid="agree-card"
      onSubmit={(e) => {
        e.preventDefault()
        if (change.trim()) refuse()
      }}
    >
      <div className="ask-head">
        <b>{t('task.status.awaiting_user')}</b>
        <Places t={t} place={steps.indexOf(step)} count={steps.length} onGo={(to) => setAt(steps[to]!.title)} />
      </div>
      <span>{title}</span>
      {shown.length > 0 && (
        <div className="ask-options">
          {shown.map((what) => (
            <button key={what} type="button" data-testid={`step-see-${what}`} onClick={() => onSee(what)}>
              {what === 'film' ? <Play /> : <FileText />}
              {what === 'film' ? t('film.play') : t('table.open', { what: t(`paper.${what}`) })}
            </button>
          ))}
        </div>
      )}
      {shown.length > 0 && <span className="hint">{t(shown.includes('film') ? 'table.noteFilm' : 'table.notePaper')}</span>}
      {shown.includes('film') && <span className="hint">{t('film.next')}</span>}
      <ToSee t={t} files={files} onOpen={open} />
      {problem && <span className="hint">{t(problem)}</span>}
      <div className="ask-options">
        {/* The second click of a double click lands on the next row. */}
        <button type="button" className="primary" data-testid="step-agree" onClick={(e) => e.detail < 2 && onAnswer(title)}>
          {t('table.agree')}
        </button>
        <button type="button" data-testid="step-refuse" onClick={(e) => e.detail < 2 && refuse()}>
          {t('table.refuse')}
        </button>
      </div>
      <div className="ask-other">
        <input data-testid="step-change" value={change} placeholder={t('table.change')} onChange={(e) => setChanges({ ...changes, [title]: e.target.value })} />
        <button className="icon-button" data-testid="step-send" title={t('ask.send')} disabled={!change.trim()}>
          <ArrowUp />
        </button>
      </div>
    </form>
  )
}

// A question in the chat: one line with its answer, which opens onto all of it.
export function AskedLine({
  t,
  question,
  answers,
  index,
  markdown,
}: {
  t: Translate
  question: Question
  answers: Answer | undefined
  index: number
  markdown(text: string): ReactNode
}): JSX.Element {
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
