import { useEffect, useRef, useState, type JSX, type PointerEvent } from 'react'
import { fitAspect } from '../../../shared/camera.js'
import { changed, cuesOf, plannedSpans, spokenLines, wordsOf, type Cue } from '../../../shared/subtitles.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import type { Span } from '../../../shared/loudness.js'
import { drawSubtitles, loadSubtitleFont } from '../engine/subtitles.js'
import { anchorOf, usePointedDialog, type Anchor } from '../dialogs/pointed-dialog.js'
import type { Workspace, WorkspaceAction } from '../app/workspace.js'
import { durationsOf, type SoundBuffers } from '../engine/sound.js'
import type { Translate } from '../i18n.js'

// The subtitles of the scene on screen: the button that switches them on and off, those drawn over the picture, the row on
// the timeline and the box one is changed in. `film`: the finished video that is shown, null for the preview; `said`:
// when its lines are heard, null until it has been listened to.
export function useSubtitles({
  ws,
  dispatch,
  bundle,
  film,
  said,
  buffers,
  t,
}: {
  ws: Workspace
  dispatch(action: WorkspaceAction): void
  bundle: SceneBundle | null
  film: string | null
  said: Record<string, Span> | null
  buffers: SoundBuffers | null
  t: Translate
}): {
  over: Cue[]
  toggle: JSX.Element | null
  row: { subtitles: Cue[] | null; onSubtitle(cue: Cue, at: Anchor): void; onSubtitleMoved(cue: Cue, span: Span): void }
  box: JSX.Element | null
} {
  const [open, setOpen] = useState<{ cue: Cue; at: Anchor } | null>(null)
  const sceneId = bundle?.scene.id
  useEffect(() => setOpen(null), [sceneId, film])
  const sounds = bundle?.sounds ?? []
  const kept = ws.scenes.find((s) => s.id === sceneId)?.subtitles
  const shown = film ?? 'preview'
  const spans = film ? said : plannedSpans(sounds, bundle?.fps ?? 1, durationsOf(buffers ?? {}))
  const cues = spans ? cuesOf(sounds, kept, shown, spans) : []
  // Whether its time was set by hand, and no longer follows the voice.
  const moved = ({ line }: Cue): boolean => {
    const own = kept?.find((k) => k.line === line)
    return own?.times?.film === shown && own.of === sounds.find((s) => s.id === line)?.text
  }
  const write = (cue: Cue, to: Parameters<typeof changed>[4], byHand: boolean): void => {
    setOpen(null)
    dispatch({ type: 'writeSubtitles', sceneId: sceneId!, lines: [changed(sounds, cues, cue, shown, to, byHand)] })
  }
  const speaks = spokenLines(sounds).length > 0
  return {
    over: ws.ui.subtitles ? cues : [],
    toggle: speaks ? (
      <button
        data-testid="toggle-subtitles"
        className={ws.ui.subtitles ? 'open' : ''}
        title={t('subtitles.hint')}
        onClick={() => dispatch({ type: 'setUi', ui: { subtitles: !ws.ui.subtitles } })}
      >
        {t('subtitles.title')}
      </button>
    ) : null,
    row: { subtitles: speaks ? cues : null, onSubtitle: (cue, at) => setOpen({ cue, at }), onSubtitleMoved: (cue, span) => write(cue, { span }, true) },
    box: open && (
      <SubtitleBox
        key={keyOf(open.cue)}
        cue={open.cue}
        anchor={open.at}
        moved={moved(open.cue)}
        t={t}
        onWords={(words) => write(open.cue, { words }, moved(open.cue))}
        onFollow={() => write(open.cue, { words: open.cue }, false)}
        onClose={() => setOpen(null)}
      />
    ),
  }
}

// The subtitles over the picture on screen, as an export draws them.
export function SubtitlesOver({ cues, at, aspect }: { cues: Cue[]; at: number; aspect: number }): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null)
  const now = cues.filter((c) => c.from <= at + 1e-3 && at + 1e-3 < c.to)
  const words = JSON.stringify(now.map(({ text, second }) => [text, second]))
  const all = JSON.stringify(cues.map(({ text, second }) => [text, second]))
  const [ready, setReady] = useState('')
  useEffect(() => {
    let gone = false
    void loadSubtitleFont(cues).then(() => gone || setReady(all))
    return () => {
      gone = true
    }
  }, [all])
  const draw = (): void => {
    const el = canvas.current!
    const [width, height] = [el.clientWidth, el.clientHeight].map((n) => Math.round(n * window.devicePixelRatio)) as [number, number]
    Object.assign(el, { width, height })
    if (now.length > 0 && width > 0) drawSubtitles(el.getContext('2d')!, fitAspect({ x: 0, y: 0, width, height }, aspect), now, 'both')
  }
  const latest = useRef(draw)
  latest.current = draw
  useEffect(() => {
    const observer = new ResizeObserver(() => latest.current())
    observer.observe(canvas.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => latest.current(), [words, ready, aspect])
  return (
    <canvas
      ref={canvas}
      className="subtitles-over"
      data-testid="subtitles-over"
      data-words={now.flatMap((c) => wordsOf(c, 'both').map((w) => w.text)).join('\n')}
    />
  )
}

const keyOf = (c: Cue): string => `${c.line} ${c.part}`
type Grip = 'from' | 'to' | 'whole'
const SHORTEST = 0.2

// The row of subtitles on the timeline: one is dragged to where it should stand, by its edges to how long, and clicked to
// change its words.
export function SubtitleLane({
  cues,
  seconds,
  fps,
  t,
  onOpen,
  onMove,
}: {
  cues: Cue[]
  // How long the lane is.
  seconds: number
  fps: number
  t: Translate
  onOpen(cue: Cue, at: Anchor): void
  onMove(cue: Cue, span: Span): void
}): JSX.Element {
  const lane = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ key: string; grip: Grip; x: number; by: number } | null>(null)
  const dragged = useRef(false)
  const spanOf = (c: Cue): Span => {
    if (drag?.key !== keyOf(c)) return c
    const by = Math.round(drag.by * fps) / fps
    const within = (v: number, low: number, high: number): number => Math.min(Math.max(v, low), high)
    if (drag.grip === 'from') return { from: within(c.from + by, 0, c.to - SHORTEST), to: c.to }
    if (drag.grip === 'to') return { from: c.from, to: within(c.to + by, c.from + SHORTEST, Math.max(seconds, c.to)) }
    const moved = within(by, -c.from, Math.max(0, seconds - c.to))
    return { from: c.from + moved, to: c.to + moved }
  }
  const pct = (s: number): string => `${(s / seconds) * 100}%`
  const down = (e: PointerEvent<HTMLButtonElement>, cue: Cue): void => {
    if (e.button !== 0) return
    dragged.current = false
    e.currentTarget.setPointerCapture(e.pointerId)
    const grip = (e.target as HTMLElement).closest<HTMLElement>('[data-grip]')?.dataset.grip as Grip | undefined
    setDrag({ key: keyOf(cue), grip: grip ?? 'whole', x: e.clientX, by: 0 })
  }
  return (
    <div className="row" ref={lane}>
      {cues.map((c) => {
        const { from, to } = spanOf(c)
        const words = [c.text, c.second].filter(Boolean).join(' / ')
        return (
          <button
            key={keyOf(c)}
            className="timeline-block subtitle-block track-dialogue"
            data-testid={`subtitle-${c.line}-${c.part}`}
            style={{ left: pct(from), width: `calc(${pct(to - from)} - var(--spacing-2xs))` }}
            title={`${words} · ${t('subtitles.blockTip')}`}
            onPointerDown={(e) => down(e, c)}
            onPointerMove={(e) => {
              if (!drag || !e.currentTarget.hasPointerCapture(e.pointerId)) return
              if (Math.abs(e.clientX - drag.x) >= 3) dragged.current = true
              if (dragged.current) setDrag({ ...drag, by: ((e.clientX - drag.x) / lane.current!.clientWidth) * seconds })
            }}
            onPointerUp={() => {
              setDrag(null)
              if (dragged.current) onMove(c, { from, to })
            }}
            onPointerCancel={() => setDrag(null)}
            onClick={(e) => dragged.current || onOpen(c, anchorOf(e.currentTarget))}
          >
            <i className="block-grip start" data-grip="from" />
            {words}
            <i className="block-grip" data-grip="to" />
          </button>
        )
      })}
    </div>
  )
}

// The words of one subtitle, opened beside its block.
function SubtitleBox({
  cue,
  anchor,
  moved,
  t,
  onWords,
  onFollow,
  onClose,
}: {
  cue: Cue
  anchor: Anchor
  moved: boolean
  t: Translate
  onWords(words: Pick<Cue, 'text' | 'second'>): void
  onFollow(): void
  onClose(): void
}): JSX.Element {
  const [text, setText] = useState(cue.text)
  const [second, setSecond] = useState(cue.second ?? '')
  const written = text !== cue.text || second !== (cue.second ?? '')
  const { box, style, onPointerDown } = usePointedDialog(anchor, () => written || onClose())
  return (
    <dialog
      ref={box}
      className="annotation-box subtitle-box"
      style={style}
      data-testid="subtitle-box"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onPointerDown={onPointerDown}
    >
      <label>
        <span className="hint">{t('subtitles.words')}</span>
        <textarea data-testid="subtitle-text" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <label>
        <span className="hint">{t('subtitles.second')}</span>
        <textarea data-testid="subtitle-second" value={second} placeholder={t('subtitles.secondEmpty')} onChange={(e) => setSecond(e.target.value)} />
      </label>
      <div className="annotation-actions">
        {moved && (
          <button data-testid="subtitle-follow" title={t('subtitles.followHint')} onClick={onFollow}>
            {t('subtitles.follow')}
          </button>
        )}
        <span className="sp" />
        <button data-testid="subtitle-close" onClick={onClose}>
          {t('dialog.close')}
        </button>
        <button className="primary" data-testid="subtitle-save" disabled={!written} onClick={() => onWords({ text, second })}>
          {t('subtitles.save')}
        </button>
      </div>
    </dialog>
  )
}
