import { useRef, useState, type JSX } from 'react'
import type { Attachment } from '../../../shared/workspace/records.js'
import { attachmentsFrom, FileChip, joinFiles } from './files.js'

interface Props {
  testId: string
  value: string
  placeholder: string
  autoFocus?: boolean
  // The files attached to what is being written, and the ones given before, which can be named as well.
  files: Attachment[]
  earlier?: Attachment[]
  onValue(value: string): void
  onFiles(files: Attachment[]): void
  onSend(): void
}

const same = (a: Attachment, b: Attachment): boolean => a.id === b.id || (a.path !== undefined && a.path === b.path)

// A box to write in where "@" lists the files that can be named; naming one given before attaches it again, so
// whoever reads the message gets it. Enter sends, Shift+Enter starts a new line, pasted files are attached.
export function FileTextarea({ testId, value, placeholder, autoFocus, files, earlier = [], onValue, onFiles, onSend }: Props): JSX.Element {
  // The "@" being typed before the caret: where it starts and what follows it.
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null)
  const [picked, setPicked] = useState(0)
  const box = useRef<HTMLTextAreaElement>(null)
  const options = mention ? [...files, ...earlier.filter((e) => !files.some((f) => same(e, f)))].filter((f) => f.name.toLowerCase().includes(mention.query.toLowerCase())) : []
  const track = ({ value: text, selectionStart, selectionEnd }: HTMLTextAreaElement): void => {
    const typed = selectionStart === selectionEnd ? /@([^\s@]*)$/.exec(text.slice(0, selectionStart)) : null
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
