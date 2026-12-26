import { useEffect, useRef, useState, type JSX } from 'react'
import type { Attachment } from '../../../shared/workspace/records.js'
import { attachmentsFrom, FileChip, joinFiles } from './files.js'

export interface Written {
  text: string
  files: Attachment[]
}

interface Props {
  testId: string
  value: string
  placeholder: string
  autoFocus?: boolean
  // The files attached to what is being written, and the ones given before, which can be named as well.
  files: Attachment[]
  earlier?: Attachment[]
  // What was sent from this box before, the newest first, brought back with the arrow keys.
  sent?: Written[]
  onValue(value: string): void
  onFiles(files: Attachment[]): void
  onSend(): void
}

const same = (a: Attachment, b: Attachment): boolean => a.id === b.id || (a.path !== undefined && a.path === b.path)

// A box to write in where "@" lists the files that can be named; naming one given before attaches it again, so
// whoever reads the message gets it. Enter sends, Shift+Enter starts a new line, pasted files are attached. An arrow
// up or down that has no line left to go to brings back what was sent before, or what was being written.
export function FileTextarea({ testId, value, placeholder, autoFocus, files, earlier = [], sent = [], onValue, onFiles, onSend }: Props): JSX.Element {
  // The "@" being typed before the caret: where it starts and what follows it.
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null)
  const [picked, setPicked] = useState(0)
  const box = useRef<HTMLTextAreaElement>(null)
  const past = sent.filter((s, i) => s.text !== sent[i - 1]?.text || s.files.length > 0)
  // Where in the past the box is, -1 being what is written now; what each place held when it was left, edits
  // included; and the words last brought back.
  const place = useRef(-1)
  const left = useRef<Record<number, Written>>({})
  const brought = useRef<string | null>(null)
  useEffect(() => {
    place.current = -1
    left.current = {}
    brought.current = null
  }, [sent.length])
  // Leaving the box on words brought back untouched leaves what was being written, not them.
  const shown = useRef(value)
  shown.current = value
  useEffect(
    () => () => {
      const draft = left.current[-1]
      if (place.current < 0 || !draft || shown.current !== brought.current) return
      onValue(draft.text)
      onFiles(draft.files)
    },
    [],
  )
  const recall = (step: number): boolean => {
    const to = place.current + step
    const next = left.current[to] ?? past[to]
    if (!next) return false
    left.current[place.current] = { text: value, files }
    place.current = to
    brought.current = next.text
    onValue(next.text)
    onFiles(next.files)
    setMention(null)
    requestAnimationFrame(() => box.current?.setSelectionRange(next.text.length, next.text.length))
    return true
  }
  const options = mention
    ? [...files, ...earlier.filter((e) => !files.some((f) => same(e, f)))].filter((f) => f.name.toLowerCase().includes(mention.query.toLowerCase()))
    : []
  const track = ({ value: text, selectionStart, selectionEnd }: HTMLTextAreaElement): void => {
    const typed = selectionStart === selectionEnd && text !== brought.current ? /@([^\s@]*)$/.exec(text.slice(0, selectionStart)) : null
    setMention(typed ? { start: typed.index, query: typed[1]! } : null)
  }
  // Puts "@name " where the "@" was typed and leaves the caret after it.
  const choose = (file: Attachment): void => {
    if (!mention) return
    const attached = files.includes(file) ? files : joinFiles(files, [file])
    if (attached !== files) onFiles(attached)
    const inserted = `@${files.includes(file) ? file.name : attached.at(-1)!.name} `
    onValue(value.slice(0, mention.start) + inserted + value.slice(box.current?.selectionStart ?? value.length))
    setMention(null)
    const at = mention.start + inserted.length
    requestAnimationFrame(() => {
      box.current?.focus()
      box.current?.setSelectionRange(at, at)
    })
  }
  return (
    <>
      <textarea
        ref={box}
        autoFocus={autoFocus}
        data-testid={testId}
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onValue(e.target.value)
          track(e.target)
          setPicked(0)
        }}
        onSelect={(e) => track(e.currentTarget)}
        onBlur={() => setMention(null)}
        onPaste={(e) => {
          const pasted = [...e.clipboardData.files]
          if (pasted.length > 0) {
            e.preventDefault()
            onFiles(joinFiles(files, attachmentsFrom(pasted)))
          }
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (options.length > 0) {
            const move = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? options.length - 1 : 0
            if (move > 0) setPicked((picked + move) % options.length)
            else if (e.key === 'Enter' || e.key === 'Tab') choose(options[picked] ?? options[0]!)
            else if (e.key === 'Escape') setMention(null)
            else return
            e.preventDefault()
            return
          }
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            onSend()
          }
          const step = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0
          const { value: text, selectionStart: at, selectionEnd } = e.currentTarget
          if (step === 0 || at !== selectionEnd || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey) return
          // Words just brought back are passed by at once; in any others the caret moves first, and only a press
          // that leaves it where it was goes to the past.
          if (text === brought.current && (at === 0 || at === text.length)) {
            if (recall(step)) e.preventDefault()
          } else setTimeout(() => box.current?.selectionStart === at && recall(step))
        }}
      />
      {options.length > 0 && (
        <ul className="mention-list" data-testid={`${testId}-mentions`}>
          {options.map((f, i) => (
            <li key={f.id} ref={i === picked ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}>
              <button type="button" className={i === picked ? 'on' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(f)}>
                <FileChip file={f} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
