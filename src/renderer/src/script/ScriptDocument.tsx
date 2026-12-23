import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { BlockNoteSchema, type PartialBlock } from '@blocknote/core'
import { createReactBlockSpec, useCreateBlockNote } from '@blocknote/react'
import { BlockNoteView } from '@blocknote/mantine'
import { useColorScheme } from '@mantine/hooks'
import '@blocknote/mantine/style.css'
import { scriptFormat, type Script } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'

// The screenplay as a BlockNote document (research doc 8.2 Script): one block type per screenplay element, the scene
// heading carrying the scene it opens.
const line = (type: 'sceneLine' | 'action' | 'character' | 'dialogue') =>
  createReactBlockSpec({ type, propSchema: {}, content: 'inline' }, { render: (p) => <div className={`sp-${type}`} ref={p.contentRef} /> })
const heading = createReactBlockSpec(
  { type: 'sceneHeading', propSchema: { sceneId: { default: '' } }, content: 'inline' },
  { render: (p) => <h2 className="sp-sceneHeading" data-scene={p.block.props.sceneId} ref={p.contentRef} /> },
)
const schema = BlockNoteSchema.create({
  blockSpecs: { sceneHeading: heading(), sceneLine: line('sceneLine')(), action: line('action')(), character: line('character')(), dialogue: line('dialogue')() },
})
type Block = PartialBlock<typeof schema.blockSchema, typeof schema.inlineContentSchema, typeof schema.styleSchema>

function toBlocks(script: Script): Block[] {
  return script.sections.flatMap((s) =>
    s.blocks.map((b): Block => (b.type === 'sceneHeading' ? { type: 'sceneHeading', props: { sceneId: s.sceneId ?? '' }, content: b.text } : { type: b.type, content: b.text })),
  )
}

const textOf = (content: unknown): string => (Array.isArray(content) ? content.map((c: { text?: string }) => c.text ?? '').join('') : '')

function toScript(blocks: { type: string; props: Record<string, unknown>; content?: unknown }[]): Script {
  const sections: Script['sections'] = []
  for (const b of blocks) {
    const type = b.type as Script['sections'][number]['blocks'][number]['type']
    if (type === 'sceneHeading' || sections.length === 0) sections.push({ sceneId: type === 'sceneHeading' ? (String(b.props.sceneId) || null) : null, blocks: [] })
    if (['sceneHeading', 'sceneLine', 'action', 'character', 'dialogue'].includes(type)) sections.at(-1)!.blocks.push({ type, text: textOf(b.content) })
    else sections.at(-1)!.blocks.push({ type: 'action', text: textOf(b.content) })
  }
  return { sections }
}

export interface ScriptMark {
  quote: string
  done: boolean
  onOpen(): void
}

interface Props {
  script: Script
  onChange(script: Script): void
  onAnnotate(quote: string, at: { x: number; y: number }): void
  marks: ScriptMark[]
  // Scrolls the heading of this scene into view and lights it; a new token asks again for the same scene.
  focus?: { sceneId: string; token: number } | null
  onSceneHeading?(sceneId: string): void
  t: Translate
}

export function ScriptDocument({ script, onChange, onAnnotate, marks, focus, onSceneHeading, t }: Props): JSX.Element {
  const initial = useMemo(() => toBlocks(script), [])
  const editor = useCreateBlockNote({ schema, ...(initial.length ? { initialContent: initial } : {}) })
  const host = useRef<HTMLDivElement>(null)
  const scheme = useColorScheme()
  // The script can be open in two places at once (the whole film and the script dialog): an edit made in the other one
  // replaces this editor's content, so neither ever writes back an old copy.
  const written = useRef(JSON.stringify(script.sections))
  useEffect(() => {
    const next = JSON.stringify(script.sections)
    if (next === written.current) return
    written.current = next
    editor.replaceBlocks(editor.document, toBlocks(script))
  }, [script, editor])
  const [selection, setSelection] = useState<{ quote: string; x: number; y: number } | null>(null)

  useEffect(() => {
    const update = (): void => {
      const s = window.getSelection()
      if (!s || s.isCollapsed || !host.current?.contains(s.anchorNode)) return setSelection(null)
      const rect = s.getRangeAt(0).getBoundingClientRect()
      setSelection({ quote: s.toString().trim(), x: rect.right, y: rect.top })
    }
    document.addEventListener('selectionchange', update)
    return () => document.removeEventListener('selectionchange', update)
  }, [])

  // Annotations on the script are drawn as highlights over the text, so the document itself never changes.
  useEffect(() => {
    if (!host.current || !('highlights' in CSS)) return
    const open = new Highlight()
    const done = new Highlight()
    const ranges: { range: Range; mark: ScriptMark }[] = []
    const walker = document.createTreeWalker(host.current, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const mark of marks) {
        const at = node.textContent?.indexOf(mark.quote) ?? -1
        if (at < 0 || !mark.quote) continue
        const range = new Range()
        range.setStart(node, at)
        range.setEnd(node, at + mark.quote.length)
        ;(mark.done ? done : open).add(range)
        ranges.push({ range, mark })
      }
    }
    CSS.highlights.set('script-note', open)
    CSS.highlights.set('script-note-done', done)
    const click = (e: MouseEvent): void => {
      const hit = ranges.find(({ range }) => [...range.getClientRects()].some((r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom))
      if (hit && window.getSelection()?.isCollapsed) hit.mark.onOpen()
    }
    const el = host.current
    el.addEventListener('click', click)
    return () => {
      el.removeEventListener('click', click)
      CSS.highlights.delete('script-note')
      CSS.highlights.delete('script-note-done')
    }
  }, [marks, script])

  useEffect(() => {
    if (!focus || !host.current) return
    const h = host.current.querySelector<HTMLElement>(`[data-scene="${focus.sceneId}"]`)
    void h?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    host.current.querySelectorAll('.sp-sceneHeading.hit').forEach((x) => x.classList.remove('hit'))
    h?.classList.add('hit')
  }, [focus])

  return (
    <div
      className={`script-page ${scriptFormat(script)}`}
      ref={host}
      data-testid="script-document"
      onClick={(e) => {
        const h = (e.target as HTMLElement).closest<HTMLElement>('.sp-sceneHeading')
        if (h?.dataset.scene) onSceneHeading?.(h.dataset.scene)
      }}
    >
      <BlockNoteView editor={editor} theme={scheme} sideMenu={false} slashMenu={false} formattingToolbar={false} onChange={() => {
          const next = toScript(editor.document as never)
          const json = JSON.stringify(next.sections)
          if (json === written.current) return
          written.current = json
          onChange(next)
        }} />
      {selection && selection.quote && (
        <button
          className="selection-note primary"
          data-testid="selection-annotate"
          style={{ left: selection.x, top: selection.y }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onAnnotate(selection.quote, { x: selection.x, y: selection.y + 24 })
            setSelection(null)
          }}
        >
          {t('annotation.selection')}
        </button>
      )}
    </div>
  )
}
