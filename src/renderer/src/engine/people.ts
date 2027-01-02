import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { evaluateFrame, POSTURE_FRAMES, type EntityFrame } from '../../../shared/evaluate.js'
import { contactOf, type AttachTarget, type Hand, type Operation, type SceneData, type Vec3 } from '../../../shared/operations.js'
import { sizeAt } from '../../../shared/pose.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { spokenSeconds } from '../../../shared/sound.js'
import { actsOf, doingAt, halves, inHand, releasesOf } from './acts.js'
import actsUrl from './assets/acts.glb?url'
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
// Getting onto a seat, the feet step to where they rest one after the other, each over this part of the way down, and
// carry the body from then on; it leans forward over them meanwhile, or it would fall onto the seat.
const STEPS = [
  [0, 0.35],
  [0.2, 0.55],
] as const
const STEP_HEIGHT = 0.04
const LEAN = THREE.MathUtils.degToRad(32)
// The figure stands with its feet far apart, one before the other, which puts a leg into the seat behind it.
const STANCE = 0.4
const CLIPS = ['walk', 'run', 'stand', 'sit', 'talk', 'sit-talk', 'crouch', 'lie'] as const
type Clip = (typeof CLIPS)[number]

interface Figure {
  scene: THREE.Group
  // Every clip by name, in its two halves.
  clips: Map<string, ReturnType<typeof halves>>
}
let person: Figure | null = null
let reading: Promise<Figure | null> | null = null
const read = (url: string): Promise<GLTF | null> => new GLTFLoader().loadAsync(url).catch(() => null)
// Read once for the whole app; without it people stay pillars.
const readPerson = (): Promise<Figure | null> =>
  (reading ??= Promise.all([read(personUrl), read(actsUrl)]).then(([figure, acts]) => {
    if (!figure) return null
    const clips = new Map([...(acts?.animations ?? []), ...figure.animations].map((c) => [c.name, halves(c)]))
    return (person = { scene: figure.scene, clips })
  }))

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
export interface Hold {
  from: number
  to: number
  rise: number
  // How many frames it takes to let go.
  fall: number
  at: { entityId: string; point?: string | undefined } | { position: Vec3 }
  // It is in the hand, and not something the hand reaches for or works on.
  carried?: true
}
const LET_GO = 8
// A hand with something else to do within so many frames goes there from where it is, not by way of the person's side.
const NEXT_SOON = 24

// Everything a person's hands reach for, hold or work on in a scene.
export function holdsOf(scene: SceneData, id: string): Record<Hand, Hold[]> {
  const holds: Record<Hand, Hold[]> = { hand_l: [], hand_r: [] }
  const handOf = (to: AttachTarget): Hand | null => (to.entityId !== id ? null : /hand_l/.test(to.point) ? 'hand_l' : /hand/.test(to.point) ? 'hand_r' : null)
  for (const o of scene.tracks[id] ?? []) {
    if (o.op !== 'reach' || o.limb === 'head') continue
    const from = contactOf(o)
    holds[o.limb].push({ from, to: o.startFrame + o.frames, rise: Math.max(1, from - o.startFrame), fall: LET_GO, at: o.target })
  }
  for (const [thing, track] of Object.entries(scene.tracks)) {
    for (const o of track)
      if (o.op === 'change_state' && o.actor === id)
        for (const hand of o.hands ?? ['hand_r' as const])
          holds[hand].push({ from: o.startFrame, to: o.endFrame, rise: LET_GO, fall: LET_GO, at: { entityId: thing } })
  }
  for (const thing of Object.keys(scene.entities)) {
    const attaches = (scene.tracks[thing] ?? []).filter((o) => o.op === 'attach')
    const first = scene.startState.attachments[thing]
    const all = [...(first ? [{ to: first, startFrame: 0, endFrame: undefined }] : []), ...attaches]
    all.forEach((a, i) => {
      const hand = handOf(a.to)
      if (hand)
        holds[hand].push({
          from: a.startFrame,
          to: Math.min(a.endFrame ?? Infinity, all[i + 1]?.startFrame ?? Infinity),
          rise: LET_GO,
          fall: LET_GO,
          at: { entityId: thing },
          carried: true,
        })
    })
  }
  for (const all of Object.values(holds)) {
    all.sort((a, b) => a.from - b.from)
    all.forEach((hold, i) => {
      const next = all[i + 1]
      const leaves = next ? next.from - next.rise : Infinity
      if (next && leaves >= hold.to && leaves - hold.to <= NEXT_SOON) Object.assign(hold, { to: leaves, fall: next.rise })
    })
  }
  return holds
}

const { clamp, smoothstep } = THREE.MathUtils
const sumOf = (all: number[]): number => all.reduce((n, v) => n + v, 0)
const uses = (hands: 'right' | 'both' | undefined, hand: Hand): boolean => hands === 'both' || (hands === 'right' && hand === 'hand_r')
// Falling and lying, the hips end this much further back than those of one who begins to get up.
const LIES_BACK = 0.31
const lyingBack = (clips: { clip: string; startFrame: number }[], frame: number): boolean =>
  /^(fall|lie)$/.test(clips.findLast((o) => o.startFrame < frame)?.clip ?? '')
export const strength = ({ from, to, rise, fall }: Hold, frame: number): number => smoothstep(frame, from - rise, from) * (1 - smoothstep(frame, to, to + fall))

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
  c.add(
    c
      .clone()
      .sub(b)
      .setLength(beyond || 1e-9),
  )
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
  const joint = a
    .clone()
    .addScaledVector(along, first * cos)
    .addScaledVector(side, first * Math.sqrt(1 - cos * cos))
  const tip = a.clone().addScaledVector(along, far)
  const between = (from: THREE.Vector3, to: THREE.Vector3): THREE.Quaternion => new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize())
  turnBone(upper, between(b.clone().sub(a), joint.clone().sub(a)), 1)
  const elbow = worldOf(lower)
  const reached = worldOf(end)
  reached.add(
    reached
      .clone()
      .sub(elbow)
      .setLength(beyond || 1e-9),
  )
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
    const figure = person
    cast = Object.entries(bundle.scene.entities)
      .filter(([id, e]) => e.kind === 'character' && bundle.shapes[id]!.body !== 'box')
      .map(([id], i) => actor(figure, bundle, graph, id, i))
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

function actor(figure: Figure, bundle: SceneBundle, graph: SceneGraph, id: string, order: number): (frame: number, at: Record<string, EntityFrame>) => void {
  const { scene, fps } = bundle
  const node = graph.nodes[id]!
  const shape = bundle.shapes[id]!
  const [w, h] = shape.size
  const pillar = node.getObjectByName('pillar') as THREE.Mesh
  const own = pillar.material as THREE.MeshStandardMaterial
  pillar.visible = false
  node.getObjectByName('cone')!.visible = false

  const body = clone(figure.scene)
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
  const limb = (names: string, side: string): [THREE.Object3D, THREE.Object3D, THREE.Object3D] =>
    names.split(' ').map((n) => bone(`${n}_${side}`)) as [THREE.Object3D, THREE.Object3D, THREE.Object3D]
  const arms = { hand_l: limb('upperarm lowerarm hand', 'l'), hand_r: limb('upperarm lowerarm hand', 'r') }
  const legs = [limb('thigh calf foot', 'l'), limb('thigh calf foot', 'r')]
  const hips = bone('pelvis')
  // The bones bent after the clips: the mixer writes a bone only when its clip moved it, so they are put back first.
  const back = bone('spine_01')
  const bent = [...Object.values(arms).flatMap(([upper, lower]) => [upper, lower]), ...legs.flat(), back]
  const clipTurns = bent.map((b) => b.quaternion.clone())

  const mixer = new THREE.AnimationMixer(body)
  const acts = actsOf(scene, id, fps, (name) => figure.clips.has(name) && !(CLIPS as readonly string[]).includes(name))
  const actions = [...CLIPS, ...new Set(acts.map((a) => a.name))].map((name) => {
    const { upper, lower } = figure.clips.get(name)!
    return [name, mixer.clipAction(upper).play(), mixer.clipAction(lower).play()] as const
  })
  // Puts the halves of every clip at their weight and their part of it.
  const pose = (at: (name: string, half: 'upper' | 'lower') => number, time: (name: string, duration: number) => number): void => {
    for (const [name, upper, lower] of actions) {
      upper.setEffectiveWeight(at(name, 'upper'))
      lower.setEffectiveWeight(at(name, 'lower'))
      upper.time = lower.time = time(name, upper.getClip().duration)
    }
    mixer.update(0)
  }
  // Where the feet rest and how they are turned in a clip, as seen from the person's place.
  const restOf = (clip: Clip, behind: number): { place: THREE.Vector3; turn: THREE.Quaternion }[] => {
    pose(
      (name) => (name === clip ? 1 : 0),
      () => 0,
    )
    body.position.set(0, 0, behind)
    node.updateWorldMatrix(true, true)
    const here = node.matrixWorld.clone().invert()
    const turned = node.getWorldQuaternion(new THREE.Quaternion()).invert()
    return legs.map(([, , foot]) => ({
      place: worldOf(foot).applyMatrix4(here),
      turn: turned.clone().multiply(foot.getWorldQuaternion(new THREE.Quaternion())),
    }))
  }
  const standing = restOf('stand', 0)
  for (const { place } of standing) place.z *= STANCE
  const seated = restOf('sit', HIPS_BEHIND * scale)
  bent.forEach((b, i) => clipTurns[i]!.copy(b.quaternion))
  const placeAt = (frame: number): { place: THREE.Vector3; turn: THREE.Quaternion } => {
    const now = evaluateFrame(scene, clamp(frame, 0, scene.lengthFrames - 1))[id]!
    return {
      place: new THREE.Vector3(...now.position),
      turn: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(now.yawDeg)),
    }
  }
  const track = scene.tracks[id] ?? []
  const moves = track.filter((o) => o.op === 'move')
  const clips = track.filter((o) => o.op === 'play_clip')
  const holds = holdsOf(scene, id)
  // Where the palm is, and which way a stick in it points.
  const palmOf = (hand: Hand): { palm: THREE.Vector3; grip: THREE.Vector3 } => {
    const [, lower, end] = arms[hand]
    const at = worldOf(end)
    const side = hand === 'hand_l' ? 'l' : 'r'
    return {
      palm: at.add(
        at
          .clone()
          .sub(worldOf(lower))
          .setLength(PALM * scale),
      ),
      grip: worldOf(bone(`index_01_${side}`))
        .sub(worldOf(bone(`pinky_01_${side}`)))
        .normalize(),
    }
  }
  // Where the hand lets go of a thing in the middle of an act, as seen from the person: the thing leaves from there.
  const thrown = releasesOf(scene, id).flatMap(({ thing, hand, frame }) => {
    const act = acts.find((a) => a.from < frame && frame <= a.to && uses(a.hands, hand))
    const size = bundle.shapes[thing]?.size
    if (!act || !size) return []
    const second = doingAt([act], frame - 1, fps)[0]!.second
    pose(
      (name) => (name === act.name ? 1 : 0),
      () => second,
    )
    body.position.set(0, 0, 0)
    node.updateWorldMatrix(true, true)
    const { palm, grip } = palmOf(hand)
    const turned = node.getWorldQuaternion(new THREE.Quaternion()).invert()
    const { place, turn } = placeAt(frame - 1)
    const left = inHand(size, new THREE.Quaternion(), node.worldToLocal(palm), grip.applyQuaternion(turned))
    return [
      {
        thing,
        frame,
        off: left.position
          .applyQuaternion(turn)
          .add(place)
          .sub(new THREE.Vector3(...evaluateFrame(scene, frame)[thing]!.position)),
        turn: turn.clone().multiply(left.quaternion),
      },
    ]
  })
  bent.forEach((b, i) => clipTurns[i]!.copy(b.quaternion))
  const lines = bundle.sounds
    .filter((s) => s.track === 'dialogue' && s.speaker === bundle.names[id] && s.text)
    .map((s) => [s.startFrame, s.startFrame + spokenSeconds(s.text!) * fps] as const)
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
    // Getting onto a seat or off it: where it begins and ends. One who walks off at once steps out of it instead.
    const change = f.clipFrom && kind === 'sit' && ratio < 0.9 ? clips.filter((o) => o.startFrame <= frame).at(-1) : undefined
    const ends = change && ([placeAt(change.startFrame), placeAt(change.startFrame + Math.min(change.frames, POSTURE_FRAMES))] as const)
    const planted = ends && ends[0].place.distanceTo(ends[1].place) < 0.8 ? ends : null
    // The way back onto a seat and forward off it is no walk.
    const going = planted ? 0 : smoothstep(speed, 0.05, 0.5) * (1 - low)
    const running = smoothstep(speed, ...RUN_SPEEDS)
    const talking = lines.reduce((n, [from, to]) => Math.max(n, smoothstep(frame, from - 4, from + 4) * (1 - smoothstep(frame, to, to + 8))), 0)
    const still = (1 - going) * (1 - low)
    const lowered = (1 - going) * low
    const doing = doingAt(acts, frame, fps)
    const has = (half: 'upper' | 'lower') =>
      doing.map(({ act, weight }) => weight * (half === 'upper' || act.kind === 'floor' ? 1 : act.legs ? (1 - going) * (1 - low) : 0))
    const taken = { upper: has('upper'), lower: has('lower') }
    const rest = { upper: 1 - sumOf(taken.upper), lower: 1 - sumOf(taken.lower) }
    const weight: Partial<Record<string, number>> = { walk: going * (1 - running), run: going * running, stand: still * (1 - talking), talk: still * talking }
    if (kind === 'sit') Object.assign(weight, { sit: lowered * (1 - talking), 'sit-talk': lowered * talking })
    else weight[kind] = lowered
    bent.forEach((b, i) => b.quaternion.copy(clipTurns[i]!))
    pose(
      (name, half) => (weight[name] ?? 0) * rest[half] + sumOf(taken[half].filter((_, i) => doing[i]!.act.name === name)),
      (name, duration) => {
        const act = doing.findLast((d) => d.act.name === name)
        if (act) return act.second
        const cycles = name === 'walk' || name === 'run' ? stride / (STRIDE[name] * scale) : name === 'lie' ? 0 : seconds / duration
        return (cycles - Math.floor(cycles)) * duration
      },
    )
    bent.forEach((b, i) => clipTurns[i]!.copy(b.quaternion))

    // Down on a seat: the hips over its middle at its height, the feet on the floor it stands on.
    body.position.set(0, 0, kind === 'sit' ? HIPS_BEHIND * scale * low : 0)
    // Somebody who gets up does so from where they came to lie.
    for (const { act, weight: w, second } of doing)
      if (act.name === 'get-up' && lyingBack(clips, act.from)) body.position.z -= LIES_BACK * scale * w * (1 - smoothstep(second, 0, act.seconds))
    body.updateMatrixWorld(true)
    if (low === 0 && !planted && going < 1)
      for (const leg of legs) {
        const place = node.worldToLocal(worldOf(leg[2]))
        place.z *= THREE.MathUtils.lerp(STANCE, 1, 1 - (1 - going) * rest.lower)
        const turn = leg[2].getWorldQuaternion(new THREE.Quaternion())
        bendLimb(leg, node.localToWorld(place), 1)
        leg[2].quaternion.copy(leg[2].parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(turn))
      }
    if (kind === 'sit' && (low > 0 || planted)) {
      const on = clips.filter((o) => o.startFrame <= frame && o.clip === lowClip).at(-1)?.on
      const seat = on && graph.nodes[on.entityId]
      const seatTop = seat && seat.position.y + (bundle.shapes[on.entityId]!.attachPoints[on.point]?.position[1] ?? bundle.shapes[on.entityId]!.size[1])
      const floor = seat ? seat.position.y : node.position.y
      const goal = seatTop !== undefined ? seatTop + HIPS_ABOVE_SEAT * scale : node.position.y + ratio * h - HEAD_ABOVE_HIPS * scale
      body.position.y = (goal - worldOf(hips).y) * low
      // On the way between standing and sitting, the feet are where they stood and where they will rest, not carried
      // along with the body.
      const here = { place: node.position.clone(), turn: node.quaternion.clone() }
      let [stood, sits, down] = [here, here, planted ? 1 : low]
      if (planted) {
        const progress = smoothstep(f.clipFrom!.progress, 0, 1)
        if (heightOf(f.lastClip) < h * 0.9) [stood, sits, down] = [planted[0], planted[1], progress]
        else [stood, sits, down] = [planted[1], planted[0], 1 - progress]
      }
      body.updateMatrixWorld(true)
      const across = new THREE.Vector3(1, 0, 0).applyQuaternion(node.quaternion)
      const lean = new THREE.Quaternion().setFromAxisAngle(across, LEAN * Math.sin(Math.PI * down))
      turnBone(back, lean, 1)
      // What is worn leans with the body.
      const waist = worldOf(back)
      for (const [worn, { attachedTo }] of Object.entries(at)) {
        const thing = attachedTo?.entityId === id && !/hand/.test(attachedTo.point) ? graph.nodes[worn] : undefined
        thing?.position.sub(waist).applyQuaternion(lean).add(waist)
        thing?.quaternion.premultiply(lean)
      }
      // Raised onto a seat nobody named, there is no telling where the floor is: the legs keep their bend.
      if (seat || ratio > 0.6)
        legs.forEach((leg, i) => {
          const [lifts, lands] = STEPS[i as 0 | 1]
          const step = smoothstep(down, lifts, lands)
          const [from, to] = [[stood, standing[i]!] as const, [sits, seated[i]!] as const].map(([at, foot]) =>
            foot.place.clone().applyQuaternion(at.turn).add(at.place),
          ) as [THREE.Vector3, THREE.Vector3]
          to.y += floor - sits.place.y
          const lift = STEP_HEIGHT * scale * Math.sin(Math.PI * step) * Math.min(1, from.distanceTo(to) / 0.1)
          const held = planted ? 1 : smoothstep(down, 0, 0.1)
          const foot = leg[2]
          const turn = foot
            .getWorldQuaternion(new THREE.Quaternion())
            .slerp(stood.turn.clone().multiply(standing[i]!.turn).slerp(sits.turn.clone().multiply(seated[i]!.turn), step), held)
          bendLimb(leg, from.lerp(to, step).setY(from.y + lift), held)
          foot.quaternion.copy(foot.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(turn))
          foot.updateMatrixWorld(true)
        })
    }

    const busy = { hand_l: 0, hand_r: 0 }
    for (const [i, { act }] of doing.entries()) for (const hand of ['hand_l', 'hand_r'] as const) if (uses(act.hands, hand)) busy[hand] += taken.upper[i]!
    const sip = doing.find((d) => d.act.name === 'drink')
    if (sip) {
      const near = sip.weight * smoothstep(sip.second, 0.15, 0.45) * (1 - smoothstep(sip.second, 0.85, 1.15))
      bendLimb(
        arms.hand_r,
        worldOf(bone('Head')).add(new THREE.Vector3(-0.03, 0.06, 0.14).multiplyScalar(scale).applyQuaternion(node.quaternion)),
        near,
        PALM * scale,
      )
    }
    for (const hand of ['hand_l', 'hand_r'] as const) {
      const arm = arms[hand]
      const goal = new THREE.Vector3()
      let sum = 0
      const near = worldOf(arm[2])
      for (const hold of holds[hand]) {
        // A hand that does something takes what it holds along; what it was told to reach for it still goes to.
        const s = strength(hold, frame) * (hold.carried ? 1 - busy[hand] : 1)
        const place = s > 0 ? handGoal(hold, near, at) : null
        if (!place) continue
        goal.addScaledVector(place, s)
        sum += s
      }
      if (sum > 0) bendLimb(arm, goal.divideScalar(sum), Math.min(1, sum), PALM * scale)
    }

    // What the hands hold goes where they take it.
    for (const [thing, { attachedTo }] of Object.entries(at)) {
      const held = attachedTo?.entityId === id && /hand/.test(attachedTo.point) ? graph.nodes[thing] : undefined
      const hand = /hand_l/.test(attachedTo?.point ?? '') ? 'hand_l' : 'hand_r'
      if (!held || busy[hand] === 0) continue
      const { palm, grip } = palmOf(hand)
      const both = doing.findLast((d) => d.act.name === 'carry')
      const to = both
        ? { position: palm.add(palmOf(hand === 'hand_l' ? 'hand_r' : 'hand_l').palm).divideScalar(2), quaternion: held.quaternion.clone() }
        : inHand(sizeAt(bundle.shapes[thing]!, at[thing]!), held.quaternion, palm, grip)
      held.position.lerp(to.position, Math.min(1, busy[hand]))
      held.quaternion.slerp(to.quaternion, Math.min(1, busy[hand]))
    }
    for (const t of thrown) {
      const thing = graph.nodes[t.thing]
      if (!thing || frame < t.frame || frame >= t.frame + LET_GO) continue
      // The world has eased it from the hand as the scene has it. It left the hand that threw it, flying at once.
      const then = evaluateFrame(scene, frame)[t.thing]!
      const left = 1 - smoothstep(frame, t.frame - 1, t.frame - 1 + LET_GO)
      thing.position.set(...then.position).addScaledVector(t.off, left)
      thing.quaternion.setFromEuler(new THREE.Euler(0, THREE.MathUtils.degToRad(then.yawDeg), 0)).slerp(t.turn, left)
    }
  }
}
