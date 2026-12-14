import { useRef, type JSX, type PointerEvent } from 'react'
import { soundRows } from '../../../shared/sound.js'
import { frameAtPointer, timelineRows } from '../../../shared/timeline.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import type { EditVersion } from '../../../shared/edit-version.js'
import type { Annotation, LightCue } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'

export type PlayState = 'start' | 'playing' | 'paused'

export interface TimelineBlock {
  row: string
  rowName: string
  startFrame: number
  endFrame: number
  label: string
}

interface Props {
  bundle: SceneBundle
  soundDurations: Record<string, number>
  frame: number
  playState: PlayState
  editVersions: EditVersion[]
  finalCutId: string
  lightCues: LightCue[]
  marks: { annotation: Annotation; color: string; letter: string }[]
  highlight: ReadonlySet<string>
  onFrame(frame: number): void
  onTogglePlay(): void
  onRestart(): void
  onCut(cutId: string): void
  onSetFinal(cutId: string): void
  onBlock(block: TimelineBlock, at: { x: number; y: number }): void
  onMark(annotation: Annotation): void
  t: Translate
  formatSeconds(seconds: number): string
}

const TRACK_CLASS = { cut: 'track-camera', character: 'track-character', 'prop-state': 'track-prop', dialogue: 'track-dialogue', sfx: 'track-sound', music: 'track-music', light: 'track-light' } as const

export function Timeline(props: Props): JSX.Element {
  const { bundle, soundDurations, frame, playState, editVersions, finalCutId, lightCues, marks, t, formatSeconds } = props
  const lanes = useRef<HTMLDivElement>(null)
  const length = bundle.scene.lengthFrames
  const pct = (f: number): string => `${(f / length) * 100}%`
  const seek = (e: PointerEvent<HTMLDivElement>): void => {
    const box = lanes.current!.getBoundingClientRect()
    props.onFrame(frameAtPointer(e.clientX - box.left, box.width, length))
  }
  const seconds = Math.floor(length / bundle.fps)
  const rows = [
    ...timelineRows(bundle.scene, bundle.cut).map((r) => ({ key: r.entityId ?? 'cut', name: r.kind === 'cut' ? t('timeline.cut') : bundle.names[r.entityId!] ?? r.entityId!, kind: r.kind, blocks: r.blocks })),
    { key: 'light', name: t('timeline.light'), kind: 'light' as const, blocks: lightCues.map((c) => ({ label: c.description, startFrame: c.startFrame, endFrame: c.endFrame })) },
    ...soundRows(bundle.sounds, soundDurations, bundle.fps, length).map((r) => ({ key: `sound-${r.track}`, name: t(`timeline.${r.track}`), kind: r.track, blocks: r.blocks })),
  ]
  const playLabel = playState === 'playing' ? `❚❚ ${t('timeline.pause')}` : playState === 'paused' ? `▶ ${t('timeline.continue')}` : `▶ ${t('timeline.play')}`
  return (
    <div className="timeline">
      <div className="controls">
        <button className="play-button" data-testid="play" onClick={props.onTogglePlay}>
          {playLabel}
        </button>
        <button data-testid="restart" onClick={props.onRestart}>
          {t('timeline.restart')}
        </button>
        <span className="timecode" data-testid="time">
          {t('timeline.time', { current: formatSeconds(frame / bundle.fps), total: formatSeconds(length / bundle.fps) })}
        </span>
        <span className="hint">{t('timeline.frame', { frame })}</span>
        <span className="hint timeline-tip" title={t('timeline.annotateTip')}>{t('timeline.annotateTip')}</span>
      </div>
      <div className="tracks">
        <div className="names">
          <div className="row ruler" />
          {rows.map((row) => (
            <div className="row name" key={row.key}>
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
              ) : (
                row.name
              )}
            </div>
          ))}
          <div className="row name">{t('timeline.notes')}</div>
        </div>
        <div
          className="lanes"
          ref={lanes}
          data-testid="timeline-lanes"
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('.timeline-block, .mark')) return
            e.currentTarget.setPointerCapture(e.pointerId)
            seek(e)
          }}
          onPointerMove={(e) => e.buttons === 1 && e.currentTarget.hasPointerCapture(e.pointerId) && seek(e)}
        >
          <div className="row ruler">
            {Array.from({ length: seconds + 1 }, (_, s) => (
              <span key={s} className={s === seconds ? 'end' : undefined} style={{ left: pct(s * bundle.fps) }}>
                {s}
              </span>
            ))}
          </div>
          {rows.map((row) => (
            <div className="row" key={row.key}>
              {row.blocks.map((b) => {
                const text =
                  'missing' in b && b.missing
                    ? t('timeline.soundMissing', { sound: b.label })
                    : 'limb' in b && b.limb
                      ? t('timeline.reach', { limb: t(`timeline.limb.${b.limb as string}`), target: b.label })
                      : b.label
                // A block too short for its label ends in an ellipsis; the full label shows on hover.
                return (
                  <button
                    key={`${b.label}-${b.startFrame}`}
                    className={`timeline-block ${TRACK_CLASS[row.kind]}${'missing' in b && b.missing ? ' missing' : ''}`}
                    style={{ left: pct(b.startFrame), width: `calc(${pct(b.endFrame - b.startFrame)} - var(--spacing-2xs))` }}
                    title={`${text} · ${t('timeline.clickToAnnotate')}`}
                    onClick={(e) => {
                      if (row.kind === 'cut') props.onFrame(b.startFrame)
                      props.onBlock({ row: row.key, rowName: row.name, startFrame: b.startFrame, endFrame: b.endFrame, label: text }, { x: e.clientX, y: e.clientY })
                    }}
                  >
                    {text}
                  </button>
                )
              })}
            </div>
          ))}
          <div className="row marks">
            {marks.map((m) => {
              const on = m.annotation.on
              const at = on.kind === 'picture' ? on.frame : on.kind === 'timeline' ? on.startFrame : null
              if (at === null) return null
              return (
                <button key={m.annotation.id} className={`mark avatar-${m.color}${props.highlight.has(m.annotation.id) ? ' highlighted' : ''}`} style={{ left: pct(at) }} title={m.annotation.text} data-testid={`mark-${m.annotation.id}`} onClick={() => props.onMark(m.annotation)}>
                  {m.letter}
                </button>
              )
            })}
          </div>
          <div className="playhead" style={{ left: pct(frame) }} />
        </div>
      </div>
    </div>
  )
}
