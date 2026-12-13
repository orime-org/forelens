import { resolveSegments, type EditVersion } from './edit-version.js'
import { evaluateFrame } from './evaluate.js'
import type { Limb, SceneData } from './operations.js'

export interface TimelineBlock {
  label: string
  // Set on a reach block; the window names the limb in the user's language.
  limb?: Limb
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
          return [{ label: target, limb: o.limb, startFrame: o.startFrame, endFrame: Math.min(o.startFrame + o.frames, length) }]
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
