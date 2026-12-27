import { useEffect, useRef, type JSX } from 'react'
import { scriptFormat, type Script } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import { Notable, type TextMark, type TextNote } from './Notable.js'

interface Props {
  script: Script
  onAnnotate(note: TextNote, at: { x: number; y: number }): void
  marks: TextMark[]
  shown?: ReadonlySet<string>
  // Scrolls the heading of this scene into view and lights it; a new token asks again for the same scene.
  focus?: { sceneId: string; token: number } | null
  onSceneHeading?(sceneId: string): void
  t: Translate
}

// The screenplay as it is laid out on paper, one element a line. The director writes it; the user pins notes on it.
export function ScriptDocument({ script, onAnnotate, marks, shown, focus, onSceneHeading, t }: Props): JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focus) host.current?.querySelector(`section[data-scene="${CSS.escape(focus.sceneId)}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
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
    >
      {script.sections.map(({ sceneId, blocks }, i) => (
        <section key={i} {...(sceneId ? { 'data-scene': sceneId } : {})}>
          {blocks.map(({ type, text }, n) =>
            type === 'sceneHeading' ? (
              <h2
                key={n}
                className={`sp-sceneHeading${sceneId && focus?.sceneId === sceneId ? ' hit' : ''}`}
                onClick={() => sceneId && onSceneHeading?.(sceneId)}
              >
                {text}
              </h2>
            ) : (
              <div key={n} className={`sp-${type}`}>
                {text}
              </div>
            ),
          )}
        </section>
      ))}
    </Notable>
  )
}
