import { resolveSegments, type EditVersion } from './edit-version.js'
import { evaluateFrame } from './evaluate.js'
import type { SceneData } from './operations.js'

export interface TimelineBlock {
  label: string
  startFrame: number
  endFrame: number
}

export interface TimelineRow {
  kind: 'cut' | 'character' | 'prop-state'
  entityId: string | null
  blocks: TimelineBlock[]
}

export function timelineRows(scene: SceneData, cut: EditVersion): TimelineRow[] {
  const length = scene.lengthFrames
  const rows: TimelineRow[] = [
    { kind: 'cut', entityId: null, blocks: resolveSegments(cut, length).map((s) => ({ label: s.cameraId, startFrame: s.startFrame, endFrame: s.endFrame })) },
  ]
  for (const [id, entity] of Object.entries(scene.entities)) {
    const track = scene.tracks[id] ?? []
    if (entity.kind === 'character') {
      // play_clip and reach are intent: they leave the pillar unchanged and are shown here and written into the prompt.
      const blocks = track.flatMap((o) => {
        if (o.op === 'play_clip') return [{ label: o.clip, startFrame: o.startFrame, endFrame: Math.min(o.startFrame + o.frames, length) }]
        if (o.op === 'reach') {
          const target = 'entityId' in o.target ? o.target.entityId + (o.target.point ? `.${o.target.point}` : '') : o.target.position.join(', ')
          return [{ label: `${o.limb} → ${target}`, startFrame: o.startFrame, endFrame: Math.min(o.startFrame + o.frames, length) }]
        }
        return []
      })
      rows.push({ kind: 'character', entityId: id, blocks })
    } else if (entity.states.length > 0) {
      const changes = [
        { frame: 0, state: evaluateFrame(scene, 0)[id]!.state! },
        ...track.flatMap((o) => (o.op === 'set_state' ? [{ frame: o.frame, state: o.state }] : [])),
      ]
      const blocks = changes.map((c, i) => ({ label: c.state, startFrame: c.frame, endFrame: changes[i + 1]?.frame ?? length }))
      rows.push({ kind: 'prop-state', entityId: id, blocks: blocks.filter((b) => b.endFrame > b.startFrame) })
    }
  }
  return rows
}

export function frameAtPointer(x: number, laneWidth: number, lengthFrames: number): number {
  return Math.min(lengthFrames - 1, Math.max(0, Math.floor((x / laneWidth) * lengthFrames)))
}

export interface PlaybackClock {
  fromFrame: number
  startedAtMs: number
  nowMs: number
  fps: number
  lengthFrames: number
}

// Playback follows the wall clock, so a slow frame is skipped and timing never drifts.
export function playbackFrame(c: PlaybackClock): { frame: number; ended: boolean } {
  const frame = c.fromFrame + Math.floor(((c.nowMs - c.startedAtMs) / 1000) * c.fps)
  return frame >= c.lengthFrames ? { frame: c.lengthFrames - 1, ended: true } : { frame, ended: false }
}
