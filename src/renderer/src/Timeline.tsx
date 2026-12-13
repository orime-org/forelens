import { useRef, type JSX, type PointerEvent } from 'react'
import { soundRows } from '../../shared/sound.js'
import { frameAtPointer, timelineRows } from '../../shared/timeline.js'
import type { SceneBundle } from '../../shared/scene-file.js'
import type { Translate } from './i18n.js'

interface Props {
  bundle: SceneBundle
  soundDurations: Record<string, number>
  frame: number
  playing: boolean
  onFrame(frame: number): void
  onTogglePlay(): void
  t: Translate
  formatSeconds(seconds: number): string
}

const TRACK_CLASS = { cut: 'track-camera', character: 'track-character', 'prop-state': 'track-prop', dialogue: 'track-dialogue', sfx: 'track-sound', music: 'track-music' } as const

export function Timeline({ bundle, soundDurations, frame, playing, onFrame, onTogglePlay, t, formatSeconds }: Props): JSX.Element {
  const lanes = useRef<HTMLDivElement>(null)
  const length = bundle.scene.lengthFrames
  const pct = (f: number): string => `${(f / length) * 100}%`
  const seek = (e: PointerEvent<HTMLDivElement>): void => {
    const box = lanes.current!.getBoundingClientRect()
    onFrame(frameAtPointer(e.clientX - box.left, box.width, length))
  }
  const seconds = Math.floor(length / bundle.fps)
  const rows = [
    ...timelineRows(bundle.scene, bundle.cut).map((r) => ({ key: r.entityId ?? 'cut', name: r.kind === 'cut' ? t('timeline.cut') : bundle.names[r.entityId!] ?? r.entityId!, kind: r.kind, blocks: r.blocks })),
    ...soundRows(bundle.sounds, soundDurations, bundle.fps, length).map((r) => ({ key: `sound-${r.track}`, name: t(`timeline.${r.track}`), kind: r.track, blocks: r.blocks })),
  ]
  return (
    <div className="timeline">
      <div className="controls">
        <button className="play-button" data-testid="play" onClick={onTogglePlay}>
          {playing ? `❚❚ ${t('timeline.pause')}` : `▶ ${t('timeline.play')}`}
        </button>
        <span className="timecode" data-testid="time">
          {t('timeline.time', { current: formatSeconds(frame / bundle.fps), total: formatSeconds(length / bundle.fps) })}
        </span>
        <span className="hint">{t('timeline.frame', { frame })}</span>
      </div>
      <div className="tracks">
        <div className="names">
          <div className="row ruler" />
          {rows.map((row) => (
            <div className="row name" key={row.key}>
              {row.name}
            </div>
          ))}
        </div>
        <div
          className="lanes"
          ref={lanes}
          data-testid="timeline-lanes"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            seek(e)
          }}
          onPointerMove={(e) => e.buttons === 1 && seek(e)}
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
                      ? t('timeline.reach', { limb: t(`timeline.limb.${b.limb}`), target: b.label })
                      : b.label
                // A block too short for its label ends in an ellipsis; the full label shows on hover.
                return (
                  <div
                    key={`${b.label}-${b.startFrame}`}
                    className={`timeline-block ${TRACK_CLASS[row.kind]}${'missing' in b && b.missing ? ' missing' : ''}`}
                    style={{ left: pct(b.startFrame), width: `calc(${pct(b.endFrame - b.startFrame)} - var(--spacing-2xs))` }}
                    title={text}
                  >
                    {text}
                  </div>
                )
              })}
            </div>
          ))}
          <div className="playhead" style={{ left: pct(frame) }} />
        </div>
      </div>
    </div>
  )
}

