import * as THREE from 'three'
import { actOf, isOver, type Act } from '../../../shared/acts.js'
import type { Hand, Operation, SceneData } from '../../../shared/operations.js'

// What a person of the preview does beside walking, sitting and standing (shared/acts.ts): which movement is seen on a
// frame, how far into it they are and how much of the body it has. All of it follows from the scene and the frame.

const { smoothstep, clamp } = THREE.MathUtils
type PlayClip = Extract<Operation, { op: 'play_clip' }>

// Frames a body takes into an act and out of it. A blow throws it at once.
const INTO = 7
const AT_ONCE = 2
const OUT_OF = 9
const STRUCK = new Set(['get-hit', 'knocked-down'])

export interface Doing extends Act {
  name: string
  from: number
  // The first frame it is no longer done on.
  to: number
  // The frame it lands on: what was thrown has left the hand, the other one is struck.
  landsOn: number
}

// Everything someone does over the scene, in order. `has`: the movements there are.
export function actsOf(scene: SceneData, id: string, fps: number, has: (name: string) => boolean): Doing[] {
  const who = scene.entities[id]
  const clips = (scene.tracks[id] ?? []).filter((o): o is PlayClip => o.op === 'play_clip')
  return clips.flatMap((o) => {
    const act = who?.acts?.includes(o.clip) ? actOf(o.clip) : undefined
    if (!act || !has(o.clip)) return []
    // Whoever lies or kneels does so until the next clip that is not done over it.
    const next = clips.find((x) => x.startFrame > o.startFrame && !isOver(who, x.clip))
    const to = act.kind === 'floor' ? (next?.startFrame ?? Infinity) : o.startFrame + o.frames
    const usual = o.startFrame + Math.round((act.lands ?? 0) * fps)
    return [{ ...act, name: o.clip, from: o.startFrame, to, landsOn: act.lands === undefined ? o.startFrame : (landingOf(scene, id, o) ?? usual) }]
  })
}

// Where the scene itself says when an act lands: the thing in the hand is let go, or somebody is struck.
function landingOf(scene: SceneData, id: string, o: PlayClip): number | undefined {
  const during = (frame: number): boolean => frame > o.startFrame && frame < o.startFrame + o.frames
  const frames =
    o.clip === 'throw'
      ? releasesOf(scene, id).map((r) => r.frame)
      : Object.entries(scene.tracks).flatMap(([other, track]) =>
          other === id ? [] : track.flatMap((x) => (x.op === 'play_clip' && (STRUCK.has(x.clip) || x.clip === 'fall') ? [x.startFrame] : [])),
        )
  return frames.filter(during).sort((a, b) => a - b)[0]
}

// The things that leave somebody's hands without being put into another hand, and on which frame.
export function releasesOf(scene: SceneData, id: string): { thing: string; hand: Hand; frame: number }[] {
  return Object.entries(scene.tracks).flatMap(([thing, track]) => {
    const attaches = track.filter((o) => o.op === 'attach')
    return attaches.flatMap((o, i) =>
      o.to.entityId === id && /hand/.test(o.to.point) && o.endFrame !== undefined && o.endFrame <= (attaches[i + 1]?.startFrame ?? Infinity)
        ? [{ thing, hand: /hand_l/.test(o.to.point) ? ('hand_l' as const) : ('hand_r' as const), frame: o.endFrame }]
        : [],
    )
  })
}

// How much of the body each act has on a frame, a later one taking over from the one before it, and the second of its
// movement. It goes at its own speed from the frame it lands on, and quicker where less time is written.
export function doingAt(acts: Doing[], frame: number, fps: number): { act: Doing; weight: number; second: number }[] {
  const doing: { act: Doing; weight: number; second: number }[] = []
  for (const act of acts) {
    if (frame < act.from || frame >= act.to + OUT_OF) continue
    const into = act.from === 0 ? 1 : smoothstep(frame, act.from - 1, act.from - 1 + (STRUCK.has(act.name) ? AT_ONCE : INTO))
    for (const before of doing) before.weight *= 1 - into
    doing.push({ act, weight: into * (1 - smoothstep(frame, act.to, act.to + OUT_OF)), second: secondOf(act, frame, fps) })
  }
  return doing.filter((d) => d.weight > 0)
}

export function secondOf({ seconds, loops, lands = 0, landsOn, from, to, kind }: Doing, frame: number, fps: number): number {
  const since = (frame - landsOn) / fps
  if (loops) return (((frame - from) / fps) % seconds) + (frame < from ? seconds : 0)
  const time = (span: number, frames: number): number => Math.max(1, (span * fps) / Math.max(1, frames))
  const pace = since < 0 ? time(lands, landsOn - from) : kind === 'floor' ? 1 : time(seconds - lands, to - landsOn)
  return clamp(lands + since * pace, 0, seconds - 1e-3)
}

// The clips of the figure in two halves, so that somebody walks or sits with the legs while the arms do something else.
const LEGS = /^(root|pelvis|thigh|calf|foot|ball)/
export function halves(clip: THREE.AnimationClip): { upper: THREE.AnimationClip; lower: THREE.AnimationClip } {
  const part = (name: string, tracks: THREE.KeyframeTrack[]): THREE.AnimationClip => new THREE.AnimationClip(`${clip.name}-${name}`, clip.duration, tracks)
  return {
    upper: part(
      'upper',
      clip.tracks.filter((t) => !LEGS.test(t.name)),
    ),
    lower: part(
      'lower',
      clip.tracks.filter((t) => LEGS.test(t.name)),
    ),
  }
}

// How a thing lies in a hand that moves: the long way of it along the grip, held near its end or, when it is small, in
// its middle. `size` is the thing's own; it stands on its origin.
const LONG = 0.35
export function inHand(
  size: readonly [number, number, number],
  thing: THREE.Quaternion,
  palm: THREE.Vector3,
  grip: THREE.Vector3,
): { position: THREE.Vector3; quaternion: THREE.Quaternion } {
  const long = size.indexOf(Math.max(...size))
  const axis = new THREE.Vector3().setComponent(long, 1)
  const quaternion = new THREE.Quaternion().setFromUnitVectors(axis.clone().applyQuaternion(thing), grip).multiply(thing)
  const held = new THREE.Vector3(0, size[1] / 2, 0)
  if (size[long]! > LONG) held.addScaledVector(axis, 0.12 - size[long]! / 2)
  return { position: palm.clone().sub(held.applyQuaternion(quaternion)), quaternion }
}
