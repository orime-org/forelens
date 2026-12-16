import type { IntentOperation } from '../../../shared/operations.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { moverOf, PACES } from '../../../shared/timing.js'
import type { Translate } from '../i18n.js'

// The written actions of a scene by id: what the timeline and the inspector edit.
export function writtenActions(bundle: Pick<SceneBundle, 'written'>): Map<string, IntentOperation> {
  return new Map(Object.values(bundle.written.scene.tracks).flatMap((track) => track.flatMap((o) => (o.id === undefined ? [] : [[o.id, o] as const]))))
}

// The written duration of an action, null when it cannot have one (a keyed move, an attach), undefined when it is
// worked out (from a pace, a turning speed or a usual length).
export function durationOf(o: IntentOperation): number | undefined | null {
  switch (o.op) {
    case 'move':
    case 'attach':
      return null
    case 'change_state':
      return o.frames ?? (o.endFrame !== undefined && o.startFrame !== undefined ? o.endFrame - o.startFrame : undefined)
    default:
      return o.frames
  }
}

// The action with its duration written as it is, or (frames undefined) worked out again.
export function withDuration(o: IntentOperation, frames: number | undefined): IntentOperation {
  const { ...copy } = o as IntentOperation & { frames?: number; endFrame?: number }
  if (copy.op === 'change_state') delete copy.endFrame
  delete copy.frames
  return (frames === undefined ? copy : { ...copy, frames }) as IntentOperation
}

// The paces a mover can take, its own included.
export function pacesOf(bundle: Pick<SceneBundle, 'scene' | 'shapes'>, entityId: string): string[] {
  return Object.keys({ ...PACES[moverOf(bundle.scene, bundle.shapes, entityId)], ...bundle.shapes[entityId]?.paces })
}

// What a walk or a turn moves by, shown on its block: its pace, or a speed written as it is. A duration written as
// it is shows nothing.
export function paceText(o: IntentOperation, bundle: Pick<SceneBundle, 'scene' | 'shapes'>, t: Translate): string | null {
  if (o.op !== 'go' || o.frames !== undefined) return null
  if (o.speed !== undefined) return o.path ? t('action.speed', { speed: o.speed }) : t('action.turnSpeed', { speed: o.speed })
  if (!o.path) return null
  return t(`pace.${o.pace ?? pacesOf(bundle, o.entityId)[0]!}`)
}
