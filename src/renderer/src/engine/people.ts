import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { EntityFrame } from '../../../shared/evaluate.js'
import { contactOf, type AttachTarget, type Hand, type Operation, type SceneData, type Vec3 } from '../../../shared/operations.js'
import { sizeAt } from '../../../shared/pose.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { spokenSeconds } from '../../../shared/sound.js'
import personUrl from './assets/person.glb?url'
import type { SceneGraph } from './scene-graph.js'

// The people of the preview: a jointed figure (Quaternius' Universal Animation Library, CC0) in each person's colour
// that walks, sits, talks and holds things, so the user can judge a shot and the acting. Everything here is worked out
// from the scene and the frame alone, so scrubbing and playing show the same picture. The white-model video keeps its
// pillars (scene-graph.ts).

// Of the figure as it is modelled, in metres.
const HEIGHT = 1.78
const HEAD_ABOVE_HIPS = 0.5 * HEIGHT
const HIPS_ABOVE_SEAT = 0.09
// Seated, its hips are this far behind its origin; a person's place in the scene is the middle of the seat.
const HIPS_BEHIND = 0.3
const PALM = 0.08
// Metres one cycle of the clip covers, measured from the foot on the ground. The run is shortened so its rhythm is a
// person's at the speeds the paces give; the foot slides a little for it.
const STRIDE = { walk: 1.32, run: 3.2 }
const RUN_SPEEDS = [2.2, 2.9] as const
const SEATED_HEIGHT = 0.73
const CLIPS = ['walk', 'run', 'stand', 'sit', 'talk', 'sit-talk', 'crouch', 'lie'] as const
type Clip = (typeof CLIPS)[number]

let person: GLTF | null = null
let reading: Promise<GLTF | null> | null = null
// Read once for the whole app; without it people stay pillars.
const readPerson = (): Promise<GLTF | null> => (reading ??= new GLTFLoader().loadAsync(personUrl).then((g) => (person = g), () => null))

// How far someone has gone by a frame, for the legs: backwards counts down, and a jump between two moves counts nothing.
export function strideAt(moves: Extract<Operation, { op: 'move' }>[], frame: number): number {
  let metres = 0
  moves.forEach(({ keys }, i) => {
    const until = Math.min(frame, moves[i + 1]?.keys[0]?.frame ?? Infinity)
    for (let k = 1; k < keys.length; k++) {
      const [a, b] = [keys[k - 1]!, keys[k]!]
      if (until <= a.frame) break
      const [dx, dz] = [b.position[0] - a.position[0], b.position[2] - a.position[2]]
      const yaw = THREE.MathUtils.degToRad((a.yawDeg + b.yawDeg) / 2)
      const ahead = dx * Math.sin(yaw) + dz * Math.cos(yaw) < -1e-6 ? -1 : 1
      metres += ahead * Math.hypot(dx, dz) * Math.min(1, (until - a.frame) / (b.frame - a.frame))
    }
  })
  return metres
}

type Low = 'sit' | 'crouch' | 'lie'
// Which way a body is lowered, told by the clip's name and height: clips are named by the agents.
export function lowPose(clip: string | null, ratio: number): Low {
  if (ratio < 0.35 || /\b(lie|lay|lying|sleep|faint|collapse|dead)|躺|睡|倒/i.test(clip ?? '')) return 'lie'
  return /crouch|kneel|squat|蹲|跪/i.test(clip ?? '') ? 'crouch' : 'sit'
}

// What a hand is on, and from when to when: the hand gets there over `rise` frames and lets go after `to`.
interface Hold {
  from: number
  to: number
  rise: number
  at: { entityId: string; point?: string | undefined } | { position: Vec3 }
}
const LET_GO = 8

// Everything a person's hands reach for, hold or work on in a scene.
export function holdsOf(scene: SceneData, id: string): Record<Hand, Hold[]> {
  const holds: Record<Hand, Hold[]> = { hand_l: [], hand_r: [] }
  const handOf = (to: AttachTarget): Hand | null => (to.entityId !== id ? null : /hand_l/.test(to.point) ? 'hand_l' : /hand/.test(to.point) ? 'hand_r' : null)
  for (const o of scene.tracks[id] ?? []) {
    if (o.op !== 'reach' || o.limb === 'head') continue
    const from = contactOf(o)
    holds[o.limb].push({ from, to: o.startFrame + o.frames, rise: Math.max(1, from - o.startFrame), at: o.target })
  }
  for (const [thing, track] of Object.entries(scene.tracks)) {
    for (const o of track) if (o.op === 'change_state' && o.actor === id) for (const hand of o.hands ?? ['hand_r' as const]) holds[hand].push({ from: o.startFrame, to: o.endFrame, rise: LET_GO, at: { entityId: thing } })
  }
  for (const thing of Object.keys(scene.entities)) {
    const attaches = (scene.tracks[thing] ?? []).filter((o) => o.op === 'attach')
    const first = scene.startState.attachments[thing]
    const all = [...(first ? [{ to: first, startFrame: 0, endFrame: undefined }] : []), ...attaches]
    all.forEach((a, i) => {
      const hand = handOf(a.to)
      if (hand) holds[hand].push({ from: a.startFrame, to: Math.min(a.endFrame ?? Infinity, all[i + 1]?.startFrame ?? Infinity), rise: LET_GO, at: { entityId: thing } })
    })
  }
  return holds
}

const { clamp, smoothstep } = THREE.MathUtils
const strength = ({ from, to, rise }: Hold, frame: number): number => smoothstep(frame, from - rise, from) * (1 - smoothstep(frame, to, to + LET_GO))

const worldOf = (o: THREE.Object3D): THREE.Vector3 => o.getWorldPosition(new THREE.Vector3())
// Turns a bone in the world by `turn`, part of the way.
function turnBone(bone: THREE.Object3D, turn: THREE.Quaternion, amount: number): void {
  const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion())
  bone.quaternion.premultiply(parent.clone().invert().multiply(new THREE.Quaternion().slerp(turn, amount)).multiply(parent))
  bone.updateMatrixWorld(true)
}

// Bends a limb of two bones so its end, `beyond` metres past the last joint, comes to `target`; the elbow or knee keeps
// the side it is on. A target out of reach is pointed at.
export function bendLimb([upper, lower, end]: [THREE.Object3D, THREE.Object3D, THREE.Object3D], target: THREE.Vector3, amount: number, beyond = 0): void {
  if (amount <= 0) return
  const [a, b] = [worldOf(upper), worldOf(lower)]
  const c = worldOf(end)
  c.add(c.clone().sub(b).setLength(beyond || 1e-9))
  const [first, second] = [a.distanceTo(b), b.distanceTo(c)]
  const goal = c.clone().lerp(target, amount)
  const along = goal.clone().sub(a)
  const far = clamp(along.length(), Math.abs(first - second) + 1e-3, first + second - 1e-3)
  along.normalize()
  const side = b.clone().sub(a)
  side.addScaledVector(along, -side.dot(along))
  if (side.lengthSq() < 1e-8) side.set(0, -1, -0.5).addScaledVector(along, -along.dot(new THREE.Vector3(0, -1, -0.5)))
  side.normalize()
  const cos = clamp((first * first + far * far - second * second) / (2 * first * far), -1, 1)
  const joint = a.clone().addScaledVector(along, first * cos).addScaledVector(side, first * Math.sqrt(1 - cos * cos))
  const tip = a.clone().addScaledVector(along, far)
  const between = (from: THREE.Vector3, to: THREE.Vector3): THREE.Quaternion => new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize())
  turnBone(upper, between(b.clone().sub(a), joint.clone().sub(a)), 1)
  const elbow = worldOf(lower)
  const reached = worldOf(end)
  reached.add(reached.clone().sub(elbow).setLength(beyond || 1e-9))
  turnBone(lower, between(reached.sub(elbow), tip.sub(elbow)), 1)
}

export interface People {
  // Settles once the figure has been read and everyone wears it.
  ready: Promise<void>
  // Puts everyone in their pose of a frame; the graph already shows that frame.
  show(frame: number, at: Record<string, EntityFrame>): void
}

export function addPeople(bundle: SceneBundle, graph: SceneGraph): People {
  let cast: ((frame: number, at: Record<string, EntityFrame>) => void)[] | null = null
  let last: [number, Record<string, EntityFrame>] | null = null
  const dress = (): void => {
    if (!person || cast) return
    const gltf = person
    cast = Object.entries(bundle.scene.entities)
      .filter(([id, e]) => e.kind === 'character' && bundle.shapes[id]!.body !== 'box')
      .map(([id], i) => actor(gltf, bundle, graph, id, i))
    if (last) for (const pose of cast) pose(...last)
  }
  dress()
  return {
    ready: person ? Promise.resolve() : readPerson().then(dress),
    show: (frame, at) => {
      last = [frame, at]
      for (const pose of cast ?? []) pose(frame, at)
    },
  }
}

function actor(gltf: GLTF, bundle: SceneBundle, graph: SceneGraph, id: string, order: number): (frame: number, at: Record<string, EntityFrame>) => void {
  const { scene, fps } = bundle
  const node = graph.nodes[id]!
  const shape = bundle.shapes[id]!
  const [w, h] = shape.size
  const pillar = node.getObjectByName('pillar') as THREE.Mesh
  const own = pillar.material as THREE.MeshStandardMaterial
  pillar.visible = false
  node.getObjectByName('cone')!.visible = false

  const body = clone(gltf.scene)
  const scale = h / HEIGHT
  // Broader or slighter than the figure, as far as a person is.
  const breadth = scale * clamp(w / h / 0.28, 0.85, 1.25)
  body.scale.set(breadth, scale, scale)
  const joints = new THREE.MeshStandardMaterial({ color: own.color.clone().multiplyScalar(0.35), roughness: 0.8 })
  own.roughness = 0.75
  body.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    o.frustumCulled = false
    o.castShadow = o.receiveShadow = true
    const paint = (m: THREE.Material): THREE.Material => (m.name === 'M_Joints' ? joints : own)
    o.material = Array.isArray(o.material) ? o.material.map(paint) : paint(o.material as THREE.Material)
  })
  node.add(body)
  const bone = (name: string): THREE.Object3D => body.getObjectByName(name)!
  // A child's head is larger for its body.
  if (h < 1.35) bone('Head').scale.setScalar(1.2)
  const limb = (names: string, side: string): [THREE.Object3D, THREE.Object3D, THREE.Object3D] => names.split(' ').map((n) => bone(`${n}_${side}`)) as [THREE.Object3D, THREE.Object3D, THREE.Object3D]
  const arms = { hand_l: limb('upperarm lowerarm hand', 'l'), hand_r: limb('upperarm lowerarm hand', 'r') }
  const legs = [limb('thigh calf foot', 'l'), limb('thigh calf foot', 'r')]
  const hips = bone('pelvis')
  // The bones bent after the clips: the mixer writes a bone only when its clip moved it, so they are put back first.
  const bent = [...Object.values(arms), ...legs].flatMap(([upper, lower]) => [upper, lower])
  const clipTurns = bent.map((b) => b.quaternion.clone())

  const mixer = new THREE.AnimationMixer(body)
  const actions = CLIPS.map((name) => [name, mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, name)!).play()] as const)
  const track = scene.tracks[id] ?? []
  const moves = track.filter((o) => o.op === 'move')
  const clips = track.filter((o) => o.op === 'play_clip')
  const holds = holdsOf(scene, id)
  const lines = bundle.sounds.filter((s) => s.track === 'dialogue' && s.speaker === bundle.names[id] && s.text).map((s) => [s.startFrame, s.startFrame + spokenSeconds(s.text!) * fps] as const)
  const window = Math.max(1, Math.round(fps / 4))
  const heightOf = (clip: string | null): number => (clip !== null && shape.clipHeights?.[clip]) || h

  // Where a hand has to be for what it holds, touches or works on.
  const handGoal = (hold: Hold, near: THREE.Vector3, at: Record<string, EntityFrame>): THREE.Vector3 | null => {
    if ('position' in hold.at) return new THREE.Vector3(...hold.at.position)
    const { entityId, point } = hold.at
    const thing = graph.nodes[entityId]
    const its = bundle.shapes[entityId]
    const now = at[entityId]
    if (!thing || !its || !now) return null
    const spot = point ? its.attachPoints[point] : undefined
    if (spot) return thing.localToWorld(new THREE.Vector3(...spot.position))
    // The nearest place on the thing itself.
    const [tw, th, td] = sizeAt(its, now)
    const p = thing.worldToLocal(near.clone())
    return thing.localToWorld(p.set(clamp(p.x, -tw / 2, tw / 2), clamp(p.y, 0, th), clamp(p.z, -td / 2, td / 2)))
  }

  return (frame, at) => {
    const f = at[id]!
    const seconds = frame / fps + order * 0.7
    const height = sizeAt(shape, f)[1]
    // The lowered clip the body is in, going into or coming out of.
    const lowClip = f.clipFrom && heightOf(f.lastClip) > h * 0.9 ? f.clipFrom.clip : f.lastClip
    const ratio = heightOf(lowClip) / h
    const kind = lowPose(lowClip, ratio)
    const low = clamp((1 - height / h) / (kind === 'lie' ? Math.max(0.1, 1 - ratio) : 1 - SEATED_HEIGHT), 0, 1)
    const stride = strideAt(moves, frame)
    const speed = (Math.abs(strideAt(moves, frame + window) - strideAt(moves, frame - window)) * fps) / (2 * window)
    const going = smoothstep(speed, 0.05, 0.5) * (1 - low)
    const running = smoothstep(speed, ...RUN_SPEEDS)
    const talking = lines.reduce((n, [from, to]) => Math.max(n, smoothstep(frame, from - 4, from + 4) * (1 - smoothstep(frame, to, to + 8))), 0)
    const still = (1 - going) * (1 - low)
    const lowered = (1 - going) * low
    const weight: Partial<Record<Clip, number>> = { walk: going * (1 - running), run: going * running, stand: still * (1 - talking), talk: still * talking }
    if (kind === 'sit') Object.assign(weight, { sit: lowered * (1 - talking), 'sit-talk': lowered * talking })
    else weight[kind] = lowered
    bent.forEach((b, i) => b.quaternion.copy(clipTurns[i]!))
    for (const [name, action] of actions) {
      const { duration } = action.getClip()
      action.setEffectiveWeight(weight[name] ?? 0)
      const cycles = name === 'walk' || name === 'run' ? stride / (STRIDE[name] * scale) : name === 'lie' ? 0 : seconds / duration
      action.time = (cycles - Math.floor(cycles)) * duration
    }
    mixer.update(0)
    bent.forEach((b, i) => clipTurns[i]!.copy(b.quaternion))

    // Down on a seat: the hips over its middle at its height, the feet on the floor it stands on.
    body.position.set(0, 0, kind === 'sit' ? HIPS_BEHIND * scale * low : 0)
    body.updateMatrixWorld(true)
    if (kind === 'sit' && low > 0) {
      const on = clips.filter((o) => o.startFrame <= frame && o.clip === lowClip).at(-1)?.on
      const seat = on && graph.nodes[on.entityId]
      const seatTop = seat && seat.position.y + (bundle.shapes[on.entityId]!.attachPoints[on.point]?.position[1] ?? bundle.shapes[on.entityId]!.size[1])
      const floor = seat ? seat.position.y : node.position.y
      const goal = seatTop !== undefined ? seatTop + HIPS_ABOVE_SEAT * scale : node.position.y + ratio * h - HEAD_ABOVE_HIPS * scale
      const feet = legs.map(([, , foot]) => worldOf(foot))
      body.position.y = (goal - worldOf(hips).y) * low
      body.updateMatrixWorld(true)
      // Raised onto a seat nobody named, there is no telling where the floor is: the legs keep their bend.
      if (seat || ratio > 0.6) legs.forEach((leg, i) => bendLimb(leg, feet[i]!.setY(feet[i]!.y + (floor - node.position.y) * low), low))
    }

    for (const hand of ['hand_l', 'hand_r'] as const) {
      const arm = arms[hand]
      const goal = new THREE.Vector3()
      let [sum, most] = [0, 0]
      const near = worldOf(arm[2])
      for (const hold of holds[hand]) {
        const s = strength(hold, frame)
        const place = s > 0 ? handGoal(hold, near, at) : null
        if (!place) continue
        goal.addScaledVector(place, s)
        sum += s
        most = Math.max(most, s)
      }
      if (sum > 0) bendLimb(arm, goal.divideScalar(sum), most, PALM * scale)
    }
  }
}
