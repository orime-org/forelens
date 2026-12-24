import { useEffect, useMemo, useRef, type JSX } from 'react'
import { BlockNoteSchema, type PartialBlock } from '@blocknote/core'
import { createReactBlockSpec, useCreateBlockNote } from '@blocknote/react'
import { BlockNoteView } from '@blocknote/mantine'
import { useColorScheme } from '@mantine/hooks'
import '@blocknote/mantine/style.css'
import { scriptFormat, type Script } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import { Notable, type TextMark, type TextNote } from './Notable.js'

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

interface Props {
  script: Script
  onChange(script: Script): void
  onAnnotate(note: TextNote, at: { x: number; y: number }): void
  marks: TextMark[]
  shown?: ReadonlySet<string>
  // Scrolls the heading of this scene into view and lights it; a new token asks again for the same scene.
  focus?: { sceneId: string; token: number } | null
  onSceneHeading?(sceneId: string): void
  t: Translate
}

export function ScriptDocument({ script, onChange, onAnnotate, marks, shown, focus, onSceneHeading, t }: Props): JSX.Element {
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
  useEffect(() => {
    if (!focus || !host.current) return
    const h = host.current.querySelector<HTMLElement>(`[data-scene="${focus.sceneId}"]`)
    void h?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    host.current.querySelectorAll('.sp-sceneHeading.hit').forEach((x) => x.classList.remove('hit'))
    h?.classList.add('hit')
  }, [focus])

  return (
    <Notable
      className={`script-page ${scriptFormat(script)}`}
      host={host}
      marks={marks}
      {...(shown ? { shown } : {})}
      onAnnotate={onAnnotate}
      t={t}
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
    </Notable>
  )
}
