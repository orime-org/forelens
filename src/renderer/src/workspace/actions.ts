import { ACTS } from '../../../shared/acts.js'
import type { IntentOperation, Vec3 } from '../../../shared/operations.js'
import { toBundle, type Prefab, type ProjectFormat, type SceneBundle, type SceneFile } from '../../../shared/scene-file.js'
import type { World } from '../../../shared/world.js'
import { Refusal } from '../../../shared/refusal.js'
import type { WrittenEditVersion } from '../../../shared/edit-version.js'
import { moverOf, PACES, paceSpeed, turnSpeedOf } from '../../../shared/timing.js'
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

// The speed a go moves at when none is written: its pace's in the project's settings or the prefab's own, and for a
// turn or a swing the turning or swinging speed, as the scene is worked out with.
export function speedInUse(o: IntentOperation, bundle: Pick<SceneBundle, 'scene' | 'shapes' | 'world'>): number | null {
  if (o.op !== 'go') return null
  const mover = moverOf(bundle.scene, bundle.shapes, o.entityId)
  const shape = bundle.shapes[o.entityId]
  return o.path ? paceSpeed(mover, shape, o.pace, bundle.world.speeds) : turnSpeedOf(mover, shape, bundle.world.speeds)
}

// A pace's name: the ones every mover has in the user's language, a prefab's own as written.
export function paceName(pace: string, t: Translate): string {
  return Object.values(PACES).some((paces) => pace in paces) ? t(`pace.${pace}`) : pace
}

// What a walk or a turn moves by, shown on its block: its pace, or a speed written as it is. A duration written as
// it is shows nothing.
export function paceText(o: IntentOperation, bundle: Pick<SceneBundle, 'scene' | 'shapes'>, t: Translate): string | null {
  if (o.op !== 'go' || o.frames !== undefined) return null
  if (o.speed !== undefined) return o.path ? t('action.speed', { speed: o.speed }) : t('action.turnSpeed', { speed: o.speed })
  if (!o.path) return null
  return paceName(o.pace ?? pacesOf(bundle, o.entityId)[0]!, t)
}

// The clips and states the built-in people and props have, in the user's language; one a project made itself keeps its
// own name.
const CLIPS = new Set(['walk', 'sit', 'stand', 'read', ...Object.keys(ACTS)])
const STATES = new Set(['open', 'closed', 'folded'])
export const clipName = (clip: string, t: Translate): string => (CLIPS.has(clip) ? t(`clip.${clip}`) : clip)
export const stateName = (state: string, t: Translate): string => (STATES.has(state) ? t(`state.${state}`) : state)

// What an action is, named by how its mover moves: a door swings, a bird flies, a car drives.
export function actionName(o: IntentOperation, bundle: Pick<SceneBundle, 'scene' | 'shapes' | 'names'>, t: Translate): string {
  const names = bundle.names
  switch (o.op) {
    case 'go': {
      const mover = moverOf(bundle.scene, bundle.shapes, o.entityId)
      if (!o.path) return mover === 'object' ? t('action.swing') : t('timeline.turn')
      return { person: t('action.go'), quadruped: t('action.go'), bird: t('action.fly'), vehicle: t('action.drive'), object: t('timeline.move') }[mover]
    }
    case 'play_clip':
      return clipName(o.clip, t)
    case 'reach':
      return t('timeline.reach', {
        limb: t(`timeline.limb.${o.limb}`),
        target: 'entityId' in o.target ? (names[o.target.entityId] ?? o.target.entityId) : o.target.position.join(', '),
      })
    case 'change_state':
      return stateName(o.state, t)
    case 'attach':
      return t('action.attach', { to: names[o.to.entityId] ?? o.to.entityId })
    case 'move':
      return t('timeline.move')
  }
}

// Why a change was not saved, in the user's language: actions by who does them and what they do, shots by their
// place in the cut and their camera. Null for anything that is not a refusal of the scene rules.
export function refusalText(
  error: unknown,
  bundle: Pick<SceneBundle, 'scene' | 'shapes' | 'names' | 'written' | 'cut'>,
  t: Translate,
  versions: WrittenEditVersion[] = [],
): string | null {
  if (!(error instanceof Refusal)) return null
  const actions = writtenActions(bundle)
  const action = (id: string): string => {
    const o = actions.get(id)
    return o ? `${bundle.names[o.entityId] ?? o.entityId} · ${actionName(o, bundle, t)}` : id
  }
  const p = error.params
  const finalCut = bundle.written.cut
  const cut = versions.find((v) => v.id === p.version) ?? finalCut
  const shot = (id: string): string => {
    const at = cut.shots.findIndex((s) => s.shotId === id)
    return at < 0 ? id : t('refusal.shot', { n: at + 1, camera: cut.shots[at]!.cameraId })
  }
  const values: Record<string, string | number> = { ...p }
  if (typeof p.action === 'string') values.action = action(p.action)
  if (typeof p.actions === 'string') values.actions = p.actions.split(',').map(action).join(', ')
  if (typeof p.shot === 'string') values.shot = shot(p.shot)
  if (typeof p.other === 'string') values.other = shot(p.other)
  if (typeof p.pace === 'string') values.pace = paceName(p.pace, t)
  // A shot or a sound whose start is refused is what the sentence is about.
  if (typeof p.sound === 'string') values.action = t('refusal.sound', { sound: p.sound })
  else if (values.action === undefined && values.shot !== undefined) values.action = values.shot
  const reason = t(`refusal.${error.code}`, values)
  return typeof p.version === 'string' && p.version !== finalCut.id ? t('refusal.inCut', { cut: p.version, reason }) : reason
}

// Why a project's physics settings cannot be saved, in the user's language: the first scene whose actions they leave
// unworkable, and the reason. Null when every scene can be worked out with them.
export function worldRefusal(
  format: ProjectFormat,
  scenes: { title: string; files?: { scene: SceneFile; prefabs: Record<string, Prefab> } | null }[],
  world: World,
  t: Translate,
): string | null {
  for (const { title, files } of scenes) {
    if (!files) continue
    try {
      toBundle({ ...format, world }, files.scene, files.prefabs)
    } catch (error) {
      const reason =
        refusalText(error, toBundle(format, files.scene, files.prefabs), t, files.scene.editVersions) ??
        (error instanceof Error ? error.message : String(error))
      return t('projectSettings.sceneDoesntFit', { scene: title, reason })
    }
  }
  return null
}

// The path of a walk as it is drawn for dragging: from where the walk starts, which its first written point only
// stands for. Null for an action without a path.
export function shownPath(bundle: Pick<SceneBundle, 'scene'>, o: IntentOperation): Vec3[] | null {
  if (o.op !== 'go' || !o.path) return null
  const move = (bundle.scene.tracks[o.entityId] ?? []).find((x) => x.op === 'move' && x.id === o.id)
  const start = move?.op === 'move' ? move.keys[0]?.position : undefined
  return start ? [start, ...o.path.slice(1)] : o.path
}
