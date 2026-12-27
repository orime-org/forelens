import { resolveSegments, type EditVersion } from './edit-version.js'
import { evaluateFrame } from './evaluate.js'
import type { Hand, Limb, SceneData } from './operations.js'

export interface TimelineBlock {
  label: string
  // Set on a reach block; the window names the limb in the user's language.
  limb?: Limb
  // Set on a change of state: who makes it and with which hands; the label is the state it ends in.
  change?: { actor?: string | undefined; hands?: Hand[] | undefined }
  // Set where a prop moves; it has no label of its own.
  move?: boolean
  // Set where a person turns, or steps aside (`step`), with no clip of their own; it has no label of its own.
  turn?: boolean
  step?: boolean
  // The written action the block comes from, where it has an id.
  opId?: string
  startFrame: number
  endFrame: number
}

export interface TimelineRow {
  kind: 'cut' | 'character' | 'prop'
  entityId: string | null
  blocks: TimelineBlock[]
}

// Everyone has a row; a prop has one when it has states, moves, or is in `alsoShow` (the props with a problem).
export function timelineRows(scene: SceneData, cut: EditVersion, alsoShow: ReadonlySet<string> = new Set()): TimelineRow[] {
  const length = scene.lengthFrames
  const rows: TimelineRow[] = [
    { kind: 'cut', entityId: null, blocks: resolveSegments(cut, length).map((s) => ({ label: s.cameraId, startFrame: s.startFrame, endFrame: s.endFrame })) },
  ]
  for (const [id, entity] of Object.entries(scene.entities)) {
    const track = scene.tracks[id] ?? []
    if (entity.kind === 'character') {
      // play_clip and reach are recorded as intent and shown here; reach leaves the pillar unchanged, and play_clip only
      // changes its height when the prefab gives that clip one (clipHeights).
      const clipIds = new Set(track.flatMap((o) => (o.op === 'play_clip' && o.id !== undefined ? [o.id] : [])))
      const blocks = track.flatMap((o): TimelineBlock[] => {
        const source = o.id === undefined ? {} : { opId: o.id }
        if (o.op === 'play_clip') return [{ label: o.clip, ...source, startFrame: o.startFrame, endFrame: Math.min(o.startFrame + o.frames, length) }]
        if (o.op === 'reach') {
          const target = 'entityId' in o.target ? o.target.entityId + (o.target.point ? `.${o.target.point}` : '') : o.target.position.join(', ')
          return [{ label: target, limb: o.limb, ...source, startFrame: o.startFrame, endFrame: Math.min(o.startFrame + o.frames, length) }]
        }
        // A written turn or side step has no clip, so its block is the move itself.
        if (o.op === 'move' && o.id !== undefined && !clipIds.has(o.id) && o.keys.length > 1)
          return [
            {
              label: '',
              ...(Math.hypot(o.keys.at(-1)!.position[0] - o.keys[0]!.position[0], o.keys.at(-1)!.position[2] - o.keys[0]!.position[2]) > 0.01
                ? { step: true }
                : { turn: true }),
              opId: o.id,
              startFrame: o.keys[0]!.frame,
              endFrame: Math.min(o.keys.at(-1)!.frame, length),
            },
          ]
        return []
      })
      rows.push({ kind: 'character', entityId: id, blocks })
      continue
    }
    const moves = track.flatMap((o): TimelineBlock[] =>
      o.op === 'move' && o.keys.length > 1
        ? [
            {
              label: '',
              move: true,
              ...(o.id === undefined ? {} : { opId: o.id }),
              startFrame: o.keys[0]!.frame,
              endFrame: Math.min(o.keys.at(-1)!.frame, length),
            },
          ]
        : [],
    )
    const changes = track.filter((o) => o.op === 'change_state')
    // A prop gets a row only when the story moves it or changes its state; the still set stays off the timeline.
    if (changes.length > 0) {
      const steady = [{ from: 0, state: evaluateFrame(scene, 0)[id]!.state! }, ...changes.map((c) => ({ from: c.endFrame, state: c.state }))]
      const blocks = steady.flatMap(({ from, state }, i): TimelineBlock[] => {
        const next = changes[i]
        const span = { label: state, startFrame: from, endFrame: next?.startFrame ?? length }
        return next
          ? [
              span,
              {
                label: next.state,
                change: { actor: next.actor, hands: next.hands },
                ...(next.id === undefined ? {} : { opId: next.id }),
                startFrame: next.startFrame,
                endFrame: next.endFrame,
              },
            ]
          : [span]
      })
      rows.push({ kind: 'prop', entityId: id, blocks: [...blocks.filter((b) => b.endFrame > b.startFrame), ...moves] })
    } else if (moves.length > 0 || alsoShow.has(id)) rows.push({ kind: 'prop', entityId: id, blocks: moves })
  }
  return rows
}

export function frameAtPointer(x: number, laneWidth: number, lengthFrames: number): number {
  return Math.min(lengthFrames - 1, Math.max(0, Math.floor((x / laneWidth) * lengthFrames)))
}
