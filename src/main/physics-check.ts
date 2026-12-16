import { Vector3 } from 'three'
import { evaluateFrame, type EntityFrame } from '../shared/evaluate.js'
import type { Operation, Vec3 } from '../shared/operations.js'
import { PROBLEM_DETAILS, type PhysicsProblem, type PhysicsReport, type ProblemDetail } from '../shared/physics.js'
import { poses, sizeAt, type Pose } from '../shared/pose.js'
import type { PhysicsInput } from '../shared/scene-file.js'
import { ceilingSolid, depthIn, distance, dropTo, floorSolid, middleOf, solidOf, wallSolids, type Solid } from './physics-geometry.js'

export type { PhysicsInput }

// Time a walker takes to reach their pace (Helbing's social force model, tau = 0.5 s): speeds are compared between
// half seconds, because straight lines between keys change speed within one frame.
const PACE_SECONDS = 0.5
// What counts as not faster: 0.1 m/s from rest, 1 degree a second.
const ENERGY_SLACK = 0.005
const SPIN_SLACK = 1
// The longest straight piece of a fall whose energy is evened out; longer ones float, which `support` reports.
const FALL_KEY_SECONDS = 0.25

interface Moment {
  frames: Record<string, EntityFrame>
  poses: Record<string, Pose>
  sizes: Record<string, Vec3>
  solids: Record<string, Solid>
}

interface Span {
  start: number
  end: number
  worst: number
}

// Runs of neighbouring entries that have a value, with the largest of each.
function runs(values: (number | null)[]): Span[] {
  const found: Span[] = []
  values.forEach((v, i) => {
    if (v === null) return
    const last = found.at(-1)
    if (last && last.end === i - 1) Object.assign(last, { end: i, worst: Math.max(last.worst, v) })
    else found.push({ start: i, end: i, worst: v })
  })
  return found
}

type Found = Omit<PhysicsProblem, 'rule' | 'detail' | 'entityId' | 'waiver'>

// Compares the keyframed motion with the project's world (design 6.3). Nothing is simulated or changed.
export function checkPhysics({ fps, scene, shapes, room, world, waivers }: PhysicsInput): PhysicsReport {
  const ids = Object.keys(scene.entities)
  const isPerson = (id: string): boolean => scene.entities[id]!.kind === 'character'
  const people = ids.filter(isPerson)
  const props = ids.filter((id) => !isPerson(id))
  const pillar = (id: string): boolean => isPerson(id) && shapes[id]!.body !== 'box'
  const limitsOf = (id: string): Record<'maxSpeed' | 'maxAcceleration' | 'reach', number> => {
    const own = shapes[id]!.limits
    return { maxSpeed: own?.maxSpeed ?? world.maxSpeed, maxAcceleration: own?.maxAcceleration ?? world.maxAcceleration, reach: own?.reach ?? world.reach }
  }
  const { gravity, tolerance } = world
  const up = gravity < 0 ? -1 : 1
  const pull = Math.abs(gravity)
  const length = scene.lengthFrames
  const everyFrame = Array.from({ length }, (_, f) => f)
  const everyStep = everyFrame.slice(1).map((f) => f - 1)
  const tracks = Object.values(scene.tracks).flat()

  // Most things stand still most of the time: a solid that has not moved is the same object as the frame before, and
  // what was measured between two of them is not measured again.
  const measured = new Map<Solid, Map<Solid, number>>()
  const depthBetween = (a: Solid, b: Solid): number => {
    const known = measured.get(a) ?? new Map<Solid, number>()
    measured.set(a, known)
    const depth = known.get(b) ?? depthIn(a, b)
    known.set(b, depth)
    return depth
  }
  const moments: Moment[] = []
  for (const f of everyFrame) {
    const frames = evaluateFrame(scene, f)
    const placed = poses(frames, shapes, gravity)
    const sizes = Object.fromEntries(ids.map((id) => [id, sizeAt(shapes[id]!, frames[id]!)]))
    const before = moments.at(-1)
    const still = (id: string): boolean => !!before && before.poses[id]!.position.equals(placed[id]!.position) && before.poses[id]!.quaternion.equals(placed[id]!.quaternion) && before.sizes[id]!.every((n, i) => n === sizes[id]![i])
    moments.push({ frames, poses: placed, sizes, solids: Object.fromEntries(ids.map((id) => [id, still(id) ? before!.solids[id]! : solidOf(placed[id]!, sizes[id]!, pillar(id))])) })
  }
  const at = (id: string, f: number): Vector3 => moments[f]!.poses[id]!.position
  const heldBy = (id: string, f: number): EntityFrame['attachedTo'] => moments[f]!.frames[id]!.attachedTo
  // What carries everything above it: the end of a chain of attachments.
  const root = (id: string, f: number): string => {
    const holder = heldBy(id, f)
    return holder ? root(holder.entityId, f) : id
  }
  const gapTo = (person: string, id: string, f: number): number => distance(middleOf(moments[f]!.poses[person]!, moments[f]!.sizes[person]![1]), moments[f]!.solids[id]!)
  const withinReach = (person: string, id: string, f: number): boolean => gapTo(person, id, f) <= limitsOf(person).reach
  // The clip last started is the one whose pose a person keeps; `on` is the thing they do it on.
  const clipAt = (id: string, f: number): Extract<Operation, { op: 'play_clip' }> | undefined =>
    (scene.tracks[id] ?? []).filter((o) => o.op === 'play_clip').findLast((o) => o.startFrame <= f)

  const problems: PhysicsProblem[] = []
  const report = (detail: ProblemDetail, entityId: string, found: Found): void => void problems.push({ rule: PROBLEM_DETAILS[detail], detail, entityId, ...found })

  // --- support: what is off the ground has to be falling ---
  const ground = up * (up > 0 ? room.min[1] : room.max[1])
  const airborne: Record<string, boolean[]> = {}
  for (const id of ids) {
    airborne[id] = everyFrame.map(() => false)
    // How far it is above whatever is under it.
    const gaps = everyFrame.map(() => 0)
    if (pull === 0 || shapes[id]!.fixed) continue
    const sunk: (number | null)[] = []
    let around: Solid[] = []
    for (const f of everyFrame) {
      const { poses: placed, sizes, solids } = moments[f]!
      const height = at(id, f).y * up - ground
      sunk.push(!heldBy(id, f) && height < -tolerance ? -height : null)
      const standingBefore = around
      around = []
      if (heldBy(id, f) || height <= tolerance) continue
      const on = clipAt(id, f)?.on
      if (on) {
        const point = placed[on.entityId]!
        const rest = new Vector3(...shapes[on.entityId]!.attachPoints[on.point]!.position).applyQuaternion(point.quaternion).add(point.position)
        if (Math.abs(rest.y - at(id, f).y) <= tolerance) continue
      }
      const others = ids.filter((o) => o !== id && root(o, f) !== id).map((o) => solids[o]!)
      around = [solids[id]!, ...others]
      const unchanged = around.length === standingBefore.length && around.every((o, i) => o === standingBefore[i])
      gaps[f] = unchanged ? gaps[f - 1]! : Math.min(height, dropTo(placed[id]!, sizes[id]!, pillar(id), tolerance, others))
      airborne[id]![f] = gaps[f] > tolerance
    }
    for (const s of runs(sunk)) report('sinks', id, { startFrame: s.start, endFrame: s.end, measured: s.worst, limit: tolerance })
    for (const s of runs(gaps.map((g) => (g > tolerance ? g : null)))) {
      const off = offFall(everyFrame.slice(s.start, s.end + 1).map((f) => at(id, f).y * up), pull, fps)
      if (off > tolerance) report('floats', id, { startFrame: s.start, endFrame: s.end, measured: s.worst, limit: tolerance })
    }
  }

  // --- how fast people move ---
  for (const id of people) {
    const { maxSpeed, maxAcceleration } = limitsOf(id)
    const flat = (v: Vector3, inAir: boolean): Vector3 => (inAir ? v.setY(0) : v)
    const speeds = everyStep.map((s) => (heldBy(id, s) || heldBy(id, s + 1) ? null : flat(at(id, s + 1).clone().sub(at(id, s)), airborne[id]![s]! || airborne[id]![s + 1]!).length() * fps))
    for (const s of runs(speeds.map((v) => (v !== null && v > maxSpeed + 1e-6 ? v : null)))) report('tooFast', id, { startFrame: s.start, endFrame: s.end + 1, measured: s.worst, limit: maxSpeed })
    for (const o of scene.tracks[id] ?? []) {
      const pace = o.op === 'play_clip' ? shapes[id]!.clipSpeeds?.[o.clip] : undefined
      if (o.op !== 'play_clip' || !pace) continue
      const offPace = speeds.map((v, s) => (v !== null && s >= o.startFrame && s < o.startFrame + o.frames && clipAt(id, s) === o && (v < pace[0] - 1e-6 || v > pace[1] + 1e-6) ? v : null))
      for (const s of runs(offPace)) report('clipPace', id, { startFrame: s.start, endFrame: s.end + 1, measured: s.worst, limitMin: pace[0], limit: pace[1], clip: o.clip })
    }
    // Only whole half seconds are compared, so someone under way when the scene begins or ends is not starting or
    // stopping at once.
    const w = Math.round(PACE_SECONDS * fps)
    const changes = everyFrame.map((f) => {
      if (f < w || f + w >= length) return null
      const window = everyFrame.slice(f - w, f + w + 1)
      if (window.some((g) => heldBy(id, g))) return null
      const turn = flat(at(id, f + w).clone().add(at(id, f - w)).addScaledVector(at(id, f), -2), window.some((g) => airborne[id]![g])).length()
      const acceleration = turn / (w / fps) ** 2
      return acceleration > maxAcceleration + 1e-6 ? acceleration : null
    })
    for (const s of runs(changes)) report('sudden', id, { startFrame: s.start, endFrame: s.end, measured: s.worst, limit: maxAcceleration })
  }

  // --- things moving with nobody touching them ---
  const touches = tracks.flatMap((o) => {
    if (o.op === 'reach' && 'entityId' in o.target) return [{ person: o.entityId, id: o.target.entityId, from: o.startFrame, to: o.startFrame + o.frames }]
    if (o.op === 'change_state' && o.actor !== undefined) return [{ person: o.actor, id: o.entityId, from: o.startFrame, to: o.endFrame }]
    return []
  })
  for (const id of props) {
    for (const f of everyFrame.slice(1)) {
      const [before, after] = [heldBy(id, f - 1), heldBy(id, f)]
      if (before?.entityId === after?.entityId && before?.point === after?.point) continue
      const holder = [root(id, f), root(id, f - 1)].find((r) => r !== id && isPerson(r))
      const reach = holder ? limitsOf(holder).reach : world.reach
      const jump = at(id, f).distanceTo(at(id, f - 1))
      if (jump > reach) report('jumps', id, { startFrame: f - 1, endFrame: f, measured: jump, limit: reach })
    }
    const touched = (f: number): boolean => touches.some((t) => t.from <= f && f <= t.to && root(t.id, f) === id && withinReach(t.person, t.id, f))
    const alone = everyStep.map((s) => !heldBy(id, s) && !heldBy(id, s + 1) && !touched(s))
    const { speeding, spinning } = gains(id, alone)
    for (const g of runs(spinning.map((v) => v?.measured ?? null))) report('spinsUp', id, { startFrame: g.start, endFrame: g.end + 1, measured: g.worst, limit: spinning[g.start]!.limit })
    for (const g of runs(speeding.map((v, s) => (spinning[s] ? null : (v?.measured ?? null))))) report('speedsUp', id, { startFrame: g.start, endFrame: g.end + 1, measured: g.worst, limit: speeding[g.start]!.limit })
  }

  // For each step, the speed and turning rate of a thing that has more of either than it was left with. What it had
  // when the scene began, or when it was last touched, is its own; after that it can only lose it.
  function gains(id: string, alone: boolean[]): Record<'speeding' | 'spinning', ({ measured: number; limit: number } | null)[]> {
    const speeding: ({ measured: number; limit: number } | null)[] = alone.map(() => null)
    const spinning = [...speeding]
    const stepOf = (s: number): { v: Vector3; spin: number } => ({ v: at(id, s + 1).clone().sub(at(id, s)).multiplyScalar(fps), spin: Math.abs(moments[s + 1]!.frames[id]!.yawDeg - moments[s]!.frames[id]!.yawDeg) * fps })
    let energyLeft = Infinity
    let spinLeft = Infinity
    for (let s = 0; s < alone.length; ) {
      if (!alone[s]) {
        energyLeft = spinLeft = Infinity
        s++
        continue
      }
      // One straight piece of the path: energy is compared between whole pieces, because inside one the height changes
      // and the speed does not.
      const { v, spin } = stepOf(s)
      let end = s + 1
      while (alone[end]) {
        const next = stepOf(end)
        if (next.v.distanceTo(v) > 1e-6 || Math.abs(next.spin - spin) > 1e-6) break
        end++
      }
      const seconds = (end - s) / fps
      const rise = Math.abs(v.y)
      const high = pull * up * ((at(id, s).y + at(id, end).y) / 2)
      const falling = rise > 0.01
      const had = v.lengthSq() / 2 + high + (falling ? (pull * Math.min(seconds, FALL_KEY_SECONDS)) ** 2 / 8 : 0)
      // Keys sit on whole frames, so a falling thing can be half a frame's travel off, or the tolerance.
      const off = Math.max(tolerance, rise / fps / 2)
      const least = (v.x ** 2 + v.z ** 2 + (falling ? Math.max(0, rise - off / seconds) : rise) ** 2) / 2 + high
      const tooMuch = least > energyLeft + ENERGY_SLACK
      const tooFast = spin > spinLeft + SPIN_SLACK
      for (let k = s; k < end; k++) {
        if (tooMuch) speeding[k] = { measured: v.length(), limit: Math.sqrt(Math.max(0, 2 * (energyLeft - high))) }
        if (tooFast) spinning[k] = { measured: spin, limit: spinLeft }
      }
      energyLeft = Math.min(energyLeft, had)
      spinLeft = Math.min(spinLeft, spin)
      s = end
    }
    return { speeding, spinning }
  }

  // --- changes of state ---
  for (const o of tracks) {
    if (o.op !== 'change_state') continue
    const span = { startFrame: o.startFrame, endFrame: Math.min(o.endFrame, length - 1) }
    const { actor } = o
    if (actor === undefined) report('nobody', o.entityId, span)
    else if (!o.hands) report('noHands', o.entityId, { ...span, otherId: actor })
    const seconds = (o.endFrame - o.startFrame) / fps
    if (seconds < world.minStateChangeSeconds - 1e-6) report('tooQuick', o.entityId, { ...span, measured: seconds, limit: world.minStateChangeSeconds })
    if (actor === undefined) continue
    const gaps = everyFrame.slice(span.startFrame, span.endFrame + 1).map((f) => (root(o.entityId, f) === actor ? 0 : gapTo(actor, o.entityId, f)))
    const { reach } = limitsOf(actor)
    for (const s of runs(gaps.map((g) => (g > reach ? g : null)))) report('outOfReach', o.entityId, { otherId: actor, startFrame: o.startFrame + s.start, endFrame: o.startFrame + s.end, measured: s.worst, limit: reach })
  }

  // --- bodies in each other ---
  const walls = wallSolids(room)
  // The surface things rest on is left to `support`.
  if (gravity >= 0) walls.push(ceilingSolid(room))
  if (gravity <= 0) walls.push(floorSolid(room))
  const tooDeep = (d: number): number | null => (d > tolerance + 1e-4 ? d : null)
  const carried = (id: string, f: number): boolean => !isPerson(id) && heldBy(id, f) !== null
  for (const [i, a] of ids.entries()) {
    if (!shapes[a]!.fixed) {
      const depths = everyFrame.map((f) => (carried(a, f) ? null : tooDeep(Math.max(...walls.map((w) => depthBetween(moments[f]!.solids[a]!, w))))))
      for (const s of runs(depths)) report('overlapsRoom', a, { startFrame: s.start, endFrame: s.end, measured: s.worst, limit: tolerance })
    }
    for (const b of ids.slice(i + 1)) {
      if (shapes[a]!.fixed && shapes[b]!.fixed) continue
      const depths = everyFrame.map((f) => {
        const deep = tooDeep(depthBetween(moments[f]!.solids[a]!, moments[f]!.solids[b]!))
        if (deep === null || carried(a, f) || carried(b, f) || root(a, f) === root(b, f)) return null
        return clipAt(a, f)?.on?.entityId === b || clipAt(b, f)?.on?.entityId === a ? null : deep
      })
      // The report is about the one who can be moved away: a person first, then a thing not fixed to the building.
      const weight = (id: string): number => (isPerson(id) ? 0 : shapes[id]!.fixed ? 2 : 1)
      const [entityId, otherId] = weight(b) < weight(a) ? [b, a] : [a, b]
      for (const s of runs(depths)) report('overlapsThing', entityId, { otherId, startFrame: s.start, endFrame: s.end, measured: s.worst, limit: tolerance })
    }
  }

  const matches = (p: PhysicsProblem, w: PhysicsInput['waivers'][number]): boolean => p.rule === w.rule && p.entityId === w.entityId && p.startFrame <= w.endFrame && w.startFrame <= p.endFrame
  return {
    problems: problems
      .map((p) => {
        const waiver = waivers.find((w) => matches(p, w))
        return waiver ? { ...p, waiver } : p
      })
      .sort((a, b) => a.startFrame - b.startFrame),
    staleWaivers: waivers.filter((w) => !problems.some((p) => matches(p, w))),
  }
}

// How far a height over time strays from free fall: adding the fall back leaves a straight line, fitted by least
// squares. Landing is keyed on a whole frame, so the last piece may be half a frame's fall off.
function offFall(heights: number[], pull: number, fps: number): number {
  const line = heights.map((h, i) => h + (pull * (i / fps) ** 2) / 2)
  const middle = (line.length - 1) / 2
  const mean = line.reduce((a, b) => a + b, 0) / line.length
  const spread = line.reduce((n, _, i) => n + (i - middle) ** 2, 0)
  const slope = spread === 0 ? 0 : line.reduce((n, y, i) => n + (i - middle) * (y - mean), 0) / spread
  const landing = line.length - FALL_KEY_SECONDS * fps
  const halfFrame = Math.max(0, (heights.at(-2) ?? 0) - heights.at(-1)!) / 2
  return Math.max(...line.map((y, i) => Math.abs(y - mean - slope * (i - middle)) - (i >= landing ? halfFrame : 0)))
}
