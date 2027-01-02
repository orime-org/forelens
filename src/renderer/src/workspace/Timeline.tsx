import { Fragment, useRef, useState, type CSSProperties, type JSX, type PointerEvent } from 'react'
import { CornerDownRight, Equal, Pause, Play, Video } from 'lucide-react'
import { soundRows } from '../../../shared/sound.js'
import { frameAtPointer, timelineRows } from '../../../shared/timeline.js'
import type { SceneBundle, SceneFile } from '../../../shared/scene-file.js'
import { resolveSegments, type EditVersion } from '../../../shared/edit-version.js'
import type { Annotation, LightCue } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import type { ShotEnds } from '../engine/cover.js'
import type { PhysicsMark } from '../app/physics-marks.js'
import { anchorOf, type Anchor } from '../dialogs/pointed-dialog.js'
import { blockText } from './block-text.js'
import { durationOf, paceText, writtenActions } from './actions.js'
import { SubtitleLane } from './Subtitles.js'
import type { Cue } from '../../../shared/subtitles.js'
import type { Span } from '../../../shared/loudness.js'

export type PlayState = 'start' | 'playing' | 'paused'

export interface TimelineBlock {
  row: string
  rowName: string
  startFrame: number
  endFrame: number
  // The moment in it that was clicked.
  frame: number
  label: string
}

interface Props {
  bundle: SceneBundle
  entities: SceneFile['entities']
  soundDurations: Record<string, number>
  frame: number
  // How many frames the time runs to: the scene's, or those of a finished video that goes on longer.
  length: number
  playState: PlayState
  editVersions: Pick<EditVersion, 'id'>[]
  finalCutId: string
  lightCues: LightCue[]
  marks: { annotation: Annotation; number: number; done: boolean }[]
  highlight: ReadonlySet<string>
  // The first and last picture of each shot, once they are drawn.
  shotEnds: ShotEnds[]
  onFrame(frame: number): void
  onTogglePlay(): void
  onRestart(): void
  onCut(cutId: string): void
  onSetFinal(cutId: string): void
  onBlock(block: TimelineBlock, at: { x: number; y: number }): void
  onMark(annotation: Annotation): void
  // Another way to film a shot of the final cut.
  onRetake(shotId: string): void
  physics: PhysicsMark[]
  onProblem(mark: PhysicsMark, at: Anchor): void
  // Opens the action check of the person or thing a row belongs to.
  onInspect(entityId: string): void
  // The right edge of an action dragged: it lasts this many frames from now on, as written.
  onDuration(opId: string, frames: number): void
  // Null in a scene where nobody speaks.
  subtitles: Cue[] | null
  onSubtitle(cue: Cue, at: Anchor): void
  onSubtitleMoved(cue: Cue, span: Span): void
  t: Translate
  formatSeconds(seconds: number): string
}

const TRACK_CLASS = {
  cut: 'track-camera',
  character: 'track-character',
  prop: 'track-prop',
  dialogue: 'track-dialogue',
  narration: 'track-dialogue',
  sfx: 'track-sound',
  music: 'track-music',
  light: 'track-light',
} as const

// The cut's row is as tall as this many others: its shots show their first and last picture.
const CUT_LINES = 3

// Blocks of a row that overlap in time each take a line of their own, the first one free. A thin band under a clip is
// not counted: it shares the clip's line.
function linesOf(blocks: { startFrame: number; endFrame: number }[]): { line: number[]; lines: number } {
  const free: number[] = []
  const banded = (b: object): boolean => 'move' in b && !!blocks[0] && !('move' in blocks[0])
  const line = blocks.map((b) => {
    if (banded(b)) return 0
    const open = free.findIndex((end) => end <= b.startFrame)
    const at = open < 0 ? free.length : open
    free[at] = b.endFrame
    return at
  })
  return { line, lines: Math.max(1, free.length) }
}

export function Timeline(props: Props): JSX.Element {
  const { bundle, entities, soundDurations, frame, length, playState, editVersions, finalCutId, lightCues, marks, t, formatSeconds } = props
  const lanes = useRef<HTMLDivElement>(null)
  const pct = (f: number): string => `${(f / length) * 100}%`
  const seek = (e: PointerEvent<HTMLDivElement>): void => {
    const box = lanes.current!.getBoundingClientRect()
    props.onFrame(frameAtPointer(e.clientX - box.left, box.width, length))
  }
  const seconds = Math.floor(length / bundle.fps)
  // A long scene shows fewer numbers on its ruler, and none so near the last one that they would run together.
  const step = [1, 2, 5, 10, 30, 60].find((n) => seconds / n <= 16) ?? 300
  const ruler = [...Array.from({ length: seconds }, (_, s) => s).filter((s) => s % step === 0 && seconds - s >= step), seconds]
  const written = writtenActions(bundle)
  // While a block's right edge is dragged: the action and the frame the edge is on.
  const [stretch, setStretch] = useState<{ opId: string; end: number; fromX: number } | null>(null)
  const frameAt = (clientX: number): number => {
    const box = lanes.current!.getBoundingClientRect()
    return Math.round(((clientX - box.left) / box.width) * length)
  }
  // A line names its speaker as the script does; the person in the scene has that name in the scene file.
  const speakerId = (speaker: string): string | undefined => Object.keys(entities).find((id) => entities[id]!.name === speaker)
  const heard = soundRows(bundle.sounds, soundDurations, bundle.fps, bundle.scene.lengthFrames).map((r) => ({
    key: `sound-${r.track}${r.speaker ? `-${r.speaker}` : ''}`,
    speaker: r.speaker,
    name: r.speaker ? `${bundle.names[speakerId(r.speaker) ?? ''] ?? r.speaker} · ${t(`timeline.${r.track}`)}` : t(`timeline.${r.track}`),
    kind: r.track,
    blocks: r.blocks,
  }))
  // What someone in the scene says is right under what they do; other voices and sounds come last.
  const acted = timelineRows(bundle.scene, bundle.cut)
  const under = (entityId: string): typeof heard => heard.filter((h) => h.speaker !== null && speakerId(h.speaker) === entityId)
  const placed = new Set(acted.flatMap((r) => (r.entityId ? under(r.entityId).map((h) => h.key) : [])))
  const rows = [
    ...acted.flatMap((r) => [
      {
        key: r.entityId ?? 'cut',
        entityId: r.entityId,
        name: r.kind === 'cut' ? t('timeline.cut') : (bundle.names[r.entityId!] ?? r.entityId!),
        kind: r.kind,
        blocks: r.blocks,
      },
      ...(r.entityId ? under(r.entityId) : []),
    ]),
    {
      key: 'light',
      name: t('timeline.light'),
      kind: 'light' as const,
      blocks: lightCues.map((c) => ({ label: c.description, startFrame: c.startFrame, endFrame: c.endFrame })),
    },
    ...heard.filter((h) => !placed.has(h.key)),
  ]
    // Light and sounds have a row once there is something in it.
    .filter((r) => 'entityId' in r || r.blocks.length > 0)
    .map((r) => ({ ...r, ...linesOf(r.blocks), ...(r.kind === 'cut' ? { lines: CUT_LINES } : {}) }))
  const tall = (row: { lines: number }): CSSProperties => ({ '--lanes': row.lines }) as CSSProperties
  return (
    <div className="timeline">
      <div className="controls">
        <button className="primary" data-testid="play" onClick={props.onTogglePlay}>
          {playState === 'playing' ? <Pause /> : <Play />}
          {t(playState === 'playing' ? 'timeline.pause' : playState === 'paused' ? 'timeline.continue' : 'timeline.play')}
        </button>
        <button data-testid="restart" onClick={props.onRestart}>
          {t('timeline.restart')}
        </button>
        <span className="timecode" data-testid="time">
          {t('timeline.time', { current: formatSeconds(frame / bundle.fps), total: formatSeconds(length / bundle.fps) })}
        </span>
        <span className="hint">{t('timeline.frame', { frame })}</span>
        <span className="hint timeline-tip" title={t('timeline.annotateTip')}>
          {t('timeline.annotateTip')}
        </span>
      </div>
      <div className="tracks">
        <div className="names">
          <div className="row ruler" />
          <div className="row name marks">{t('timeline.notes')}</div>
          {rows.map((row) => (
            <Fragment key={row.key}>
              <div className={`row name${placed.has(row.key) ? ' spoken' : ''}`} style={tall(row)} title={row.name}>
                {row.kind === 'cut' && editVersions.length > 1 ? (
                  <span className="cut-versions">
                    <select data-testid="cut-select" value={bundle.cut.id} onChange={(e) => props.onCut(e.target.value)}>
                      {editVersions.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.id === finalCutId ? t('timeline.finalCut', { cut: v.id }) : v.id}
                        </option>
                      ))}
                    </select>
                    {bundle.cut.id !== finalCutId && (
                      <button data-testid="set-final-cut" onClick={() => props.onSetFinal(bundle.cut.id)}>
                        {t('timeline.setFinal')}
                      </button>
                    )}
                  </span>
                ) : 'entityId' in row && row.entityId ? (
                  <button
                    className="row-name"
                    data-testid={`row-${row.entityId}`}
                    title={t('physics.inspect', { name: row.name })}
                    onClick={() => props.onInspect(row.entityId!)}
                  >
                    {row.name}
                  </button>
                ) : (
                  <span className="row-text">{placed.has(row.key) ? t(`timeline.${row.kind}`) : row.name}</span>
                )}
              </div>
              {row.kind === 'cut' && props.subtitles && <div className="row name">{t('subtitles.title')}</div>}
            </Fragment>
          ))}
        </div>
        <div
          className="lanes"
          ref={lanes}
          data-testid="timeline-lanes"
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('.timeline-block, .physics-mark, .mark, .marks-add')) return
            e.currentTarget.setPointerCapture(e.pointerId)
            seek(e)
          }}
          onPointerMove={(e) => e.buttons === 1 && e.currentTarget.hasPointerCapture(e.pointerId) && seek(e)}
        >
          <div className="row ruler">
            {ruler.map((s) => (
              <span key={s} className={s === seconds ? 'end' : undefined} style={{ left: pct(s * bundle.fps) }}>
                {s}
              </span>
            ))}
          </div>
          <div className="row marks">
            {/* A click anywhere in this row is a note on that moment: on the shot that is on then. */}
            <button
              className="marks-add"
              data-testid="marks-add"
              title={t('timeline.addNote')}
              onClick={(e) => {
                const at = e.detail === 0 ? frame : Math.min(Math.max(frameAt(e.clientX), 0), length - 1)
                const cut = rows.find((r) => r.kind === 'cut')!
                const shot = cut.blocks.findLast((b) => b.startFrame <= at)
                if (!shot) return
                props.onFrame(at)
                props.onBlock(
                  {
                    row: cut.key,
                    rowName: cut.name,
                    startFrame: shot.startFrame,
                    endFrame: shot.endFrame,
                    frame: at,
                    label: blockText(shot, bundle, t, written),
                  },
                  { x: e.clientX, y: e.clientY },
                )
              }}
            >
              {marks.length === 0 && t('timeline.addNote')}
            </button>
            {/* The playhead's piece in this row, which covers the long one, so that a note's number stays readable on it. */}
            <div className="marks-line" style={{ left: pct(frame) }} />
            {marks.map((m) => {
              const on = m.annotation.on
              const at = on.kind === 'picture' ? on.frame : on.kind === 'timeline' ? (on.frame ?? on.startFrame) : null
              if (at === null) return null
              return (
                <button
                  key={m.annotation.id}
                  className={`mark${m.done ? ' done' : ''}${props.highlight.has(m.annotation.id) ? ' highlighted' : ''}`}
                  style={{ left: pct(at) }}
                  title={m.annotation.text}
                  data-testid={`mark-${m.annotation.id}`}
                  onClick={() => props.onMark(m.annotation)}
                >
                  {m.number}
                </button>
              )
            })}
          </div>
          {rows.map((row) => (
            <Fragment key={row.key}>
              <div className="row" style={tall(row)}>
                {row.blocks.map((b, n) => {
                  const opId = 'opId' in b ? b.opId : undefined
                  const action = opId !== undefined ? written.get(opId) : undefined
                  const text =
                    'missing' in b && b.missing
                      ? t('timeline.soundMissing', { sound: b.label })
                      : 'entityId' in row
                        ? blockText(b, bundle, t, written)
                        : b.label
                  // The first block of an action carries its marks; a walk's clip and its move share the action.
                  const first = action && row.blocks.find((x) => 'opId' in x && x.opId === opId) === b
                  const end = stretch && stretch.opId === opId && first ? Math.max(b.startFrame + 1, stretch.end) : b.endFrame
                  const pace = first && action ? paceText(action, bundle, t) : null
                  const ends = row.kind === 'cut' ? props.shotEnds.find((s) => s.startFrame === b.startFrame) : undefined
                  const retaken =
                    row.kind === 'cut' && bundle.cut.id === props.finalCutId
                      ? resolveSegments(bundle.cut, bundle.scene.lengthFrames).find((s) => s.startFrame === b.startFrame)?.shotId
                      : undefined
                  const follows = first && action && action.op !== 'move' ? (action.after ? 'after' : action.with ? 'with' : null) : null
                  // A block too short for its label ends in an ellipsis; the full label shows on hover.
                  return (
                    <button
                      key={`${b.label}-${b.startFrame}-${opId ?? ''}`}
                      className={`timeline-block ${TRACK_CLASS[row.kind]}${'missing' in b && b.missing ? ' missing' : ''}${'move' in b && !('move' in row.blocks[0]!) ? ' under' : ''}`}
                      data-op={first ? opId : undefined}
                      style={
                        { left: pct(b.startFrame), width: `calc(${pct(end - b.startFrame)} - var(--spacing-2xs))`, '--lane': row.line[n] } as CSSProperties
                      }
                      title={`${pace ? `${pace} · ` : ''}${text} · ${t('timeline.clickToAnnotate')}`}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('.block-grip')) return
                        if (retaken && (e.target as HTMLElement).closest('.block-retake')) return props.onRetake(retaken)
                        // The playhead goes to where the click was, so the picture above is what the note is about. A key
                        // has no place on the block: that is its beginning.
                        const at = e.detail === 0 ? b.startFrame : Math.min(Math.max(frameAt(e.clientX), b.startFrame), b.endFrame - 1)
                        props.onFrame(at)
                        props.onBlock(
                          { row: row.key, rowName: row.name, startFrame: b.startFrame, endFrame: b.endFrame, frame: at, label: text },
                          { x: e.clientX, y: e.clientY },
                        )
                      }}
                    >
                      {follows && (
                        <i className="block-follows" title={t(`action.${follows}Hint`)}>
                          {follows === 'after' ? <CornerDownRight /> : <Equal />}
                        </i>
                      )}
                      <span className="block-text">
                        {text}
                        {pace && <span className="block-pace">{pace}</span>}
                      </span>
                      {row.kind === 'cut' && (
                        <span className="shot-ends" data-testid="shot-ends">
                          {[ends?.first, ends?.last].map((src, i) => (src ? <img key={i} src={src} alt="" draggable={false} /> : <i key={i} />))}
                        </span>
                      )}
                      {retaken && (
                        <i className="block-retake" data-testid={`retake-${retaken}`} title={t('shot.change')}>
                          <Video />
                        </i>
                      )}
                      {first && action && durationOf(action) !== null && (
                        <i
                          className="block-grip"
                          data-testid={`grip-${opId}`}
                          title={t('action.dragToFix')}
                          onPointerDown={(e) => {
                            e.stopPropagation()
                            e.currentTarget.setPointerCapture(e.pointerId)
                            setStretch({ opId: opId!, end: b.endFrame, fromX: e.clientX })
                          }}
                          onPointerMove={(e) =>
                            e.currentTarget.hasPointerCapture(e.pointerId) && stretch && setStretch({ ...stretch, end: frameAt(e.clientX) })
                          }
                          onPointerUp={(e) => {
                            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                            // A press on the edge that does not drag leaves the length as it is.
                            const dragged = stretch !== null && Math.abs(e.clientX - stretch.fromX) >= 3
                            setStretch(null)
                            if (dragged) props.onDuration(opId!, Math.max(1, frameAt(e.clientX) - b.startFrame))
                          }}
                        />
                      )}
                    </button>
                  )
                })}
                {'entityId' in row &&
                  props.physics
                    .filter((m) => m.entityId === row.entityId)
                    .map((m) => (
                      <button
                        key={`${m.startFrame}-${m.endFrame}-${m.stale?.id ?? ''}`}
                        className={`physics-mark${m.stale ? ' stale' : m.problems[0]!.waiver ? ' kept' : ''}`}
                        data-testid={`physics-${m.entityId}`}
                        style={{
                          left: `calc(${pct(m.startFrame)} + ${pct(Math.min(m.endFrame + 1, length) - m.startFrame)} / 2)`,
                          width: pct(Math.min(m.endFrame + 1, length) - m.startFrame),
                        }}
                        title={m.stale ? t('physics.reason.stale') : t(`physics.rule.${m.problems[0]!.detail}`)}
                        onClick={(e) => props.onProblem(m, anchorOf(e.currentTarget))}
                      />
                    ))}
              </div>
              {row.kind === 'cut' && props.subtitles && (
                <SubtitleLane
                  cues={props.subtitles}
                  seconds={length / bundle.fps}
                  fps={bundle.fps}
                  t={t}
                  onOpen={props.onSubtitle}
                  onMove={props.onSubtitleMoved}
                />
              )}
            </Fragment>
          ))}
          <div className="playhead" style={{ left: pct(frame) }} />
        </div>
      </div>
    </div>
  )
}
