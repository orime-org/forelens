import { useEffect, useRef, useState, type HTMLAttributes, type JSX, type RefObject } from 'react'
import type { AnnotationOn } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'

export type TextNote = Pick<Extract<AnnotationOn, { kind: 'script' }>, 'quote' | 'sceneId'>
export interface TextMark extends TextNote {
  id: string
  done: boolean
  onOpen(): void
}

const NO_SHOWN: ReadonlySet<string> = new Set()
// Room above the words for the button, so that it is never cut by the top of the page.
const BUTTON = 36

// Every place the words stand in, as ranges. What is selected across lines has breaks the page's text nodes do not, so
// the two are compared without white space.
export function rangesOf(root: Node, quote: string): Range[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let text = ''
  const at: [Node, number][] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const words = node.textContent ?? ''
    for (let i = 0; i < words.length; i++) {
      if (/\s/.test(words[i]!)) continue
      text += words[i]
      at.push([node, i])
    }
  }
  const words = quote.replace(/\s/g, '')
  const found: Range[] = []
  for (let i = words ? text.indexOf(words) : -1; i >= 0; i = text.indexOf(words, i + words.length)) {
    const range = new Range()
    range.setStart(...at[i]!)
    const [last, end] = at[i + words.length - 1]!
    range.setEnd(last, end + 1)
    found.push(range)
  }
  return found
}

// The box around the selected words themselves. A range over whole paragraphs measures as wide as the page.
function boxOfWords(range: Range): { right: number; top: number; bottom: number } {
  const root = range.commonAncestorContainer
  const rects: DOMRect[] = []
  const measure = (node: Node): void => {
    const part = new Range()
    part.setStart(node, node === range.startContainer ? range.startOffset : 0)
    part.setEnd(node, node === range.endContainer ? range.endOffset : (node.textContent ?? '').length)
    if (part.toString().trim()) rects.push(...part.getClientRects())
  }
  if (root.nodeType === Node.TEXT_NODE) measure(root)
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if (range.intersectsNode(node)) measure(node)
  if (rects.length === 0) return range.getBoundingClientRect()
  return { right: Math.max(...rects.map((r) => r.right)), top: Math.min(...rects.map((r) => r.top)), bottom: Math.max(...rects.map((r) => r.bottom)) }
}

// The part of the page the text scrolls in.
function viewOf(el: Element): DOMRect {
  let at: Element = el
  while (at.parentElement && !/auto|scroll/.test(getComputedStyle(at).overflowY)) at = at.parentElement
  return at.getBoundingClientRect()
}

// Text the user can pin notes on: a button beside what they select, and the noted words marked. The marks are drawn
// over the text, so the document itself never changes. An element with `data-scene` holds one scene.
export function Notable({ marks, shown = NO_SHOWN, onAnnotate, host, t, children, ...rest }: { marks: TextMark[]; shown?: ReadonlySet<string>; onAnnotate(note: TextNote, at: { x: number; y: number }): void; host?: RefObject<HTMLDivElement | null>; t: Translate } & HTMLAttributes<HTMLDivElement>): JSX.Element {
  const own = useRef<HTMLDivElement>(null)
  const box = host ?? own
  const [selection, setSelection] = useState<{ note: TextNote; range: Range; x: number; y: number; bottom: number } | null>(null)

  useEffect(() => {
    const update = (): void => {
      const s = window.getSelection()
      if (!s || s.isCollapsed || !box.current?.contains(s.anchorNode) || !box.current.contains(s.focusNode)) return setSelection(null)
      const range = s.getRangeAt(0)
      const words = boxOfWords(range)
      const view = viewOf(box.current)
      const sceneId = range.startContainer.parentElement?.closest<HTMLElement>('section[data-scene]')?.dataset['scene']
      const quote = s.toString().trim()
      setSelection(quote ? { note: { quote, ...(sceneId ? { sceneId } : {}) }, range: range.cloneRange(), x: words.right, y: Math.min(Math.max(words.top, view.top + BUTTON), view.bottom), bottom: words.bottom } : null)
    }
    document.addEventListener('selectionchange', update)
    // The button stays beside the words when the page scrolls under it.
    document.addEventListener('scroll', update, true)
    return () => {
      document.removeEventListener('selectionchange', update)
      document.removeEventListener('scroll', update, true)
    }
  }, [box])

  const scrolledFor = useRef<ReadonlySet<string> | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el || marks.length === 0) return
    let ranges: { range: Range; mark: TextMark }[] = []
    // Two texts can be on show, one in a dialog over the other: each adds and takes away its own.
    const drawn = (done: boolean): Highlight => {
      const name = done ? 'script-note-done' : 'script-note'
      if (!CSS.highlights.has(name)) CSS.highlights.set(name, new Highlight())
      return CSS.highlights.get(name)!
    }
    const wipe = (): void => ranges.forEach((r) => drawn(r.mark.done).delete(r.range))
    const draw = (): void => {
      wipe()
      ranges = marks.flatMap((mark) => {
        const scene = mark.sceneId && el.querySelector(`section[data-scene="${CSS.escape(mark.sceneId)}"]`)
        return rangesOf(scene || el, mark.quote).map((range) => ({ range, mark }))
      })
      ranges.forEach((r) => drawn(r.mark.done).add(r.range))
      const asked = shown.size > 0 && scrolledFor.current !== shown && ranges.find((r) => shown.has(r.mark.id))
      const scroller = asked && el.closest('.script-view, .file-text')
      if (!asked || !scroller) return
      scrolledFor.current = shown
      const view = scroller.getBoundingClientRect()
      scroller.scrollBy({ top: asked.range.getBoundingClientRect().top - view.top - view.height / 3 })
    }
    draw()
    // The text can come later than the page, and the director rewrites it.
    const watch = new MutationObserver(draw)
    watch.observe(el, { childList: true, characterData: true, subtree: true })
    const click = (e: MouseEvent): void => {
      const hit = ranges.find(({ range }) => [...range.getClientRects()].some((r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom))
      if (hit && window.getSelection()?.isCollapsed) hit.mark.onOpen()
    }
    el.addEventListener('click', click)
    return () => {
      watch.disconnect()
      el.removeEventListener('click', click)
      wipe()
    }
  }, [marks, shown, box])

  return (
    <div ref={box} {...rest}>
      {children}
      {selection && (
        <button
          className="selection-note primary"
          data-testid="selection-annotate"
          style={{ left: selection.x, top: selection.y }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            CSS.highlights.set('noting', new Highlight(selection.range))
            onAnnotate(selection.note, { x: selection.x, y: selection.bottom })
            setSelection(null)
          }}
        >
          {t('annotation.selection')}
        </button>
      )}
    </div>
  )
}
