import { Box3, Vector3 } from 'three'
import { PROBLEM_DETAILS, type PhysicsProblem, type PhysicsReport, type ProblemDetail } from '../shared/physics.js'
import type { PhysicsInput } from '../shared/scene-file.js'
import { ceilingSolid, floorSolid, passesInto, wallSolids, type Solid } from './physics-geometry.js'
import { physicsScene, type PhysicsScene } from './physics-scene.js'
import { moverOf, startStopRates, wrap } from '../shared/timing.js'

// Time a walker takes to reach their pace (Helbing's social force model, tau = 0.5 s): speeds are compared between
// half seconds, because straight lines between keys change speed within one frame.
const PACE_SECONDS = 0.5
// What counts as not faster, beyond how exactly keys are written: 0.03 m/s from rest, 1 degree a second.
const ENERGY_SLACK = 0.0005
const SPIN_SLACK = 1
// Keys are written to the centimetre and the whole degree, so two pieces of an even movement differ by this much over
// their length.
const KEY_SLIP = 0.03
const KEY_TURN_SLIP = 2
// The longest straight piece of a fall whose energy is evened out; longer ones float, which `support` reports.
const FALL_KEY_SECONDS = 0.25

// How far, in degrees, a person may walk from where they face, and for how many metres it is only a step aside.
const ASIDE = 60
const STEP_ASIDE = 1

// How far apart, in metres from the middle of one body to the middle of the other, two people stand who face each other.
// Where acquaintances stand closest it is about 0.6 m between them (Argentina, in Sorokowska et al., 2017);
// the rest is their bodies. A second of it is only passing by.
const FACE_TO_FACE = 0.9
const PASSING_SECONDS = 1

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
type Report = (detail: ProblemDetail, entityId: string, found: Found) => void

// Compares the keyframed motion with the project's world (design 6.3). Nothing is simulated or changed.
export function checkPhysics(input: PhysicsInput): PhysicsReport {
  const problems: PhysicsProblem[] = []
  const report: Report = (detail, entityId, found) => void problems.push({ rule: PROBLEM_DETAILS[detail], detail, entityId, ...found })
  const s = physicsScene(input)
  const airborne = checkSupport(input, s, report)
  checkPeople(input, s, airborne, report)
  checkFacing(input, s, report)
  checkDistance(input, s, report)
  checkLeaps(input, s, report)
  checkUntouched(input, s, airborne, report)
  checkChangesOfState(input, s, report)
  checkSitting(input, s, report)
  checkOverlaps(input, s, report)

  const { waivers } = input
  const matches = (p: PhysicsProblem, w: PhysicsInput['waivers'][number]): boolean =>
    !w.gone && p.rule === w.rule && p.entityId === w.entityId && p.startFrame <= w.endFrame && w.startFrame <= p.endFrame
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

// What is off the ground has to be falling. Returns which frames each thing is off the ground on.
function checkSupport({ fps, shapes, world: { gravity, tolerance } }: PhysicsInput, s: PhysicsScene, report: Report): Record<string, boolean[]> {
  const airborne: Record<string, boolean[]> = {}
  for (const id of s.ids) {
    const free = s.everyFrame.map((f) => gravity !== 0 && !shapes[id]!.fixed && !s.flies(id) && !s.heldBy(id, f))
    const gaps = s.everyFrame.map((f) => (free[f] && s.heightOf(id, f) > tolerance ? s.gapBelow(id, f) : 0))
    airborne[id] = gaps.map((g) => g > tolerance)
    for (const r of runs(s.everyFrame.map((f) => (free[f] && s.heightOf(id, f) < -tolerance ? -s.heightOf(id, f) : null))))
      report('sinks', id, { startFrame: r.start, endFrame: r.end, measured: r.worst, limit: tolerance })
    for (const r of runs(gaps.map((g) => (g > tolerance ? g : null)))) {
      const heights = s.everyFrame.slice(r.start, r.end + 1).map((f) => s.heightOf(id, f))
      if (offFall(heights, Math.abs(gravity), fps) > tolerance)
        report('floats', id, { startFrame: r.start, endFrame: r.end, measured: r.worst, limit: tolerance })
    }
    // Attached to a thing and with nothing under it, it stays up only because the scene says so: a bag stuck to the back
    // of a chair without a hook was filmed that way. What really holds it is for whoever judges the reason to say.
    const hung = s.everyFrame.map((f) => {
      const gap = s.hangsBy(id, f)
      return gap !== undefined && gap > tolerance ? gap : null
    })
    for (const r of runs(hung))
      report('hangs', id, { otherId: s.heldBy(id, r.start)!.entityId, startFrame: r.start, endFrame: r.end, measured: r.worst, limit: tolerance })
  }
  return airborne
}

// How far a height over time strays from free fall: adding the fall back leaves a straight line, fitted by least
// squares. Landing is keyed on a whole frame, before or after the real one, so the last piece may be a frame's fall off.
function offFall(heights: number[], pull: number, fps: number): number {
  const line = heights.map((h, i) => h + (pull * (i / fps) ** 2) / 2)
  const middle = (line.length - 1) / 2
  const mean = line.reduce((a, b) => a + b, 0) / line.length
  const spread = line.reduce((n, _, i) => n + (i - middle) ** 2, 0)
  const slope = spread === 0 ? 0 : line.reduce((n, y, i) => n + (i - middle) * (y - mean), 0) / spread
  const landing = line.length - FALL_KEY_SECONDS * fps
  const lastFrame = Math.max(0, (heights.at(-2) ?? 0) - heights.at(-1)!)
  return Math.max(...line.map((y, i) => Math.abs(y - mean - slope * (i - middle)) - (i >= landing ? lastFrame : 0)))
}

// How fast people move, and how fast they change it.

function checkPeople({ fps, scene, shapes, world }: PhysicsInput, s: PhysicsScene, airborne: Record<string, boolean[]>, report: Report): void {
  for (const id of s.ids.filter(s.movesItself)) {
    const { maxSpeed, maxAcceleration } = s.limitsOf(id)
    // In the air only the way along the ground is theirs; up and down is for `support`.
    const flat = (v: Vector3, inAir: boolean): Vector3 => (inAir ? v.setY(0) : v)
    const speeds = s.everyStep.map((f) =>
      s.heldBy(id, f) || s.heldBy(id, f + 1) || s.leftOut(id, f)
        ? null
        : flat(
            s
              .at(id, f + 1)
              .clone()
              .sub(s.at(id, f)),
            airborne[id]![f]! || airborne[id]![f + 1]!,
          ).length() * fps,
    )
    for (const r of runs(speeds.map((v) => (v !== null && v > maxSpeed + 1e-6 ? v : null))))
      report('tooFast', id, { startFrame: r.start, endFrame: r.end + 1, measured: r.worst, limit: maxSpeed })
    for (const o of scene.tracks[id] ?? []) {
      const pace = o.op === 'play_clip' ? shapes[id]!.clipSpeeds?.[o.clip] : undefined
      if (o.op !== 'play_clip' || !pace) continue
      // Starting off and coming to a stop are slower than any walk: at the beginning of the clip the slowest pace asked
      // rises from nothing over the project's start time, or at the rate walks are worked out to start at if that is
      // slower, and at the end it falls back to nothing the same way.
      const { startSeconds, stopSeconds } = world.speeds
      const { speedUp, slowDown } = startStopRates(moverOf(scene, shapes, id), shapes[id], world)
      const slowest = (f: number): number => {
        const after = (f - o.startFrame) / fps
        const before = (o.startFrame + o.frames - 1 - f) / fps
        return Math.max(0, Math.min(pace[0] * Math.min(1, after / startSeconds, before / stopSeconds), speedUp * after, slowDown * before))
      }
      const offPace = speeds.map((v, f) =>
        v !== null && f >= o.startFrame && f < o.startFrame + o.frames && s.clipAt(id, f) === o && (v < slowest(f) - 1e-6 || v > pace[1] + 1e-6) ? v : null,
      )
      for (const r of runs(offPace))
        report('clipPace', id, { startFrame: r.start, endFrame: r.end + 1, measured: r.worst, limitMin: pace[0], limit: pace[1], clip: o.clip })
    }
    // Only whole half seconds are compared, so someone under way when the scene begins or ends is not starting or
    // stopping at once.
    const w = Math.round(PACE_SECONDS * fps)
    const changes = s.everyFrame.map((f) => {
      if (f < w || f + w >= s.everyFrame.length) return null
      const window = s.everyFrame.slice(f - w, f + w + 1)
      if (window.some((g) => s.heldBy(id, g)) || window.slice(1).some((g) => s.leftOut(id, g - 1))) return null
      const turn = flat(
        s
          .at(id, f + w)
          .clone()
          .add(s.at(id, f - w))
          .addScaledVector(s.at(id, f), -2),
        window.some((g) => airborne[id]![g]),
      ).length()
      const acceleration = turn / (w / fps) ** 2
      return acceleration > maxAcceleration + 1e-6 ? acceleration : null
    })
    for (const r of runs(changes)) report('sudden', id, { startFrame: r.start, endFrame: r.end, measured: r.worst, limit: maxAcceleration })
  }
}

// Which way people face. Between two keys the body turns through every degree written, so 180 after -148 is nearly a
// full circle the wrong way; and people walk where they look, but for a step or two.
function checkFacing({ fps, world }: PhysicsInput, s: PhysicsScene, report: Report): void {
  for (const id of s.ids.filter(s.isPerson)) {
    let turn = { from: 0, by: 0 }
    let aside = { from: 0, metres: 0, worst: 0 }
    const settle = (f: number): void => {
      if (Math.abs(turn.by) > 180 + KEY_TURN_SLIP) report('turnsRound', id, { startFrame: turn.from, endFrame: f, measured: Math.abs(turn.by), limit: 180 })
      turn = { from: f, by: 0 }
    }
    const arrive = (f: number): void => {
      if (aside.metres > STEP_ASIDE) report('walksAside', id, { startFrame: aside.from, endFrame: f, measured: aside.worst, limit: ASIDE })
      aside = { from: f, metres: 0, worst: 0 }
    }
    for (const f of s.everyStep) {
      const held = s.heldBy(id, f) || s.heldBy(id, f + 1) || s.leftOut(id, f)
      // Within one frame nothing is seen of the way round.
      const by = wrap(s.yaw(id, f + 1) - s.yaw(id, f))
      const way = s
        .at(id, f + 1)
        .clone()
        .sub(s.at(id, f))
      const metres = Math.hypot(way.x, way.z)
      // Going round something in a curve wider than their own body is walking, not turning.
      const onTheSpot = metres < (Math.abs(by) * Math.PI) / 180 / 2
      if (held || !onTheSpot || by * turn.by < 0) settle(f)
      if (!held && onTheSpot) turn.by += by
      const off = Math.abs(wrap((Math.atan2(way.x, way.z) * 180) / Math.PI - s.yaw(id, f) - by / 2))
      if (held || metres * fps < 0.2 || off <= ASIDE) arrive(f + 1)
      else Object.assign(aside, { metres: aside.metres + metres, worst: Math.max(aside.worst, off) })
    }
    const rates = s.everyStep.map((f) => {
      const rate = Math.abs(wrap(s.yaw(id, f + 1) - s.yaw(id, f))) * fps
      return !s.heldBy(id, f) && !s.heldBy(id, f + 1) && !s.leftOut(id, f) && rate > world.maxTurnSpeed + KEY_TURN_SLIP * fps ? rate : null
    })
    for (const r of runs(rates)) report('turnsFast', id, { startFrame: r.start, endFrame: r.end + 1, measured: r.worst, limit: world.maxTurnSpeed })
    settle(s.everyFrame.length - 1)
    arrive(s.everyFrame.length - 1)
  }
}

// People who face each other nearer than people stand. The pillars of the white model hide it, since they have no arms
// and shoulders, and a video model then moves the two apart, and the camera with them.
function checkDistance({ fps }: PhysicsInput, s: PhysicsScene, report: Report): void {
  const people = s.ids.filter(s.isPerson)
  const facesTo = (a: string, b: string, f: number): boolean => {
    const way = s.at(b, f).clone().sub(s.at(a, f))
    return Math.abs(wrap((Math.atan2(way.x, way.z) * 180) / Math.PI - s.yaw(a, f))) <= ASIDE
  }
  for (const [i, a] of people.entries())
    for (const b of people.slice(i + 1)) {
      const near = s.everyFrame.map((f) => {
        const way = s.at(b, f).clone().sub(s.at(a, f))
        const apart = Math.hypot(way.x, way.z)
        // One on the other's back or in their arms, or on another floor, is no pair that stands face to face.
        return apart < FACE_TO_FACE - KEY_SLIP && Math.abs(way.y) < 1 && !s.heldBy(a, f) && !s.heldBy(b, f) && facesTo(a, b, f) && facesTo(b, a, f)
          ? -apart
          : null
      })
      for (const r of runs(near))
        if (r.end - r.start >= PASSING_SECONDS * fps)
          report('tooClose', a, { otherId: b, startFrame: r.start, endFrame: r.end, measured: -r.worst, limit: FACE_TO_FACE })
    }
}

// Things that are somewhere else from one frame to the next: taken or put down from afar, people suddenly on or off
// something, and things that leap while a hand is on them.
function checkLeaps({ world }: PhysicsInput, s: PhysicsScene, report: Report): void {
  for (const id of s.ids) {
    for (const f of s.everyStep) {
      if (s.leftOut(id, f)) continue
      const [before, after] = [s.heldBy(id, f), s.heldBy(id, f + 1)]
      const leap = s.at(id, f).distanceTo(s.at(id, f + 1))
      if (before?.entityId === after?.entityId && before?.point === after?.point) {
        if (!before && leap > world.reach && s.touched(id, f)) report('jumps', id, { startFrame: f, endFrame: f + 1, measured: leap, limit: world.reach })
        continue
      }
      // Whoever takes it or gets on, measured where the two were before; or whoever lets go or gets off, where they are
      // after.
      const holder = (after ?? before)!.entityId
      const free = after ? f : f + 1
      const person = s.isPerson(id) ? id : s.root(holder, free)
      const other = s.isPerson(id) ? holder : id
      if (!s.isPerson(person)) {
        if (leap > world.reach) report('jumps', id, { startFrame: f, endFrame: f + 1, measured: leap, limit: world.reach })
        continue
      }
      const { reach } = s.limitsOf(person)
      const gap = s.gapTo(person, other, free)
      // A hand that is far out itself, as on a creature with long arms, takes nothing from afar.
      if (gap > reach && leap > reach)
        report('takenFar', id, { otherId: s.isPerson(id) ? holder : person, startFrame: f, endFrame: f + 1, measured: gap, limit: reach })
    }
  }
}

type Excess = { measured: number; limit: number } | null

// Things that gain speed or start to turn with nobody touching them.
function checkUntouched(input: PhysicsInput, s: PhysicsScene, airborne: Record<string, boolean[]>, report: Report): void {
  for (const id of s.ids.filter((i) => !s.movesItself(i))) {
    const { speeding, spinning } = gains(input, s, id, airborne[id]!)
    for (const r of runs(spinning.map((v) => v?.measured ?? null)))
      report('spinsUp', id, { startFrame: r.start, endFrame: r.end + 1, measured: r.worst, limit: spinning[r.start]!.limit })
    for (const r of runs(speeding.map((v, f) => (spinning[f] ? null : (v?.measured ?? null)))))
      report('speedsUp', id, { startFrame: r.start, endFrame: r.end + 1, measured: r.worst, limit: speeding[r.start]!.limit })
  }
}

// For each step, the speed and turning rate of a thing that has more of either than it was left with. What it had when
// it was last touched is its own, and after that it can only lose it. A thing at rest on something, or fixed to the
// building, when the scene begins has none; one already in the air, or adrift without gravity, keeps what it has.
function gains({ fps, shapes, world }: PhysicsInput, s: PhysicsScene, id: string, airborne: boolean[]): Record<'speeding' | 'spinning', Excess[]> {
  const pull = Math.abs(world.gravity)
  const speeding: Excess[] = s.everyStep.map(() => null)
  const spinning = [...speeding]
  const alone = s.everyStep.map((f) => !s.heldBy(id, f) && !s.heldBy(id, f + 1) && !s.touched(id, f) && !s.leftOut(id, f))
  const heightEnergy = (f: number): number => pull * s.heightOf(id, f)
  const atRest = shapes[id]!.fixed || (pull > 0 && !airborne[0])
  let energyLeft = atRest ? heightEnergy(0) : Infinity
  let spinLeft = atRest ? 0 : Infinity

  // The path from `start` to `end`, as the even movement it comes to. Something in the air falls.
  const pieceOf = (start: number, end: number) => {
    const seconds = (end - start) / fps
    const v = s.at(id, end).clone().sub(s.at(id, start)).divideScalar(seconds)
    const spin = (s.yaw(id, end) - s.yaw(id, start)) / seconds
    return { v, spin, seconds, falling: pull > 0 && (airborne[start]! || airborne[end]! || Math.abs(v.y) > 0.01) }
  }
  // Frames keyed in one straight line.
  const straight = (from: number): number => {
    const first = pieceOf(from, from + 1)
    let end = from + 1
    while (alone[end] && pieceOf(end, end + 1).v.distanceTo(first.v) < 1e-6 && Math.abs(pieceOf(end, end + 1).spin - first.spin) < 1e-6) end++
    return end
  }
  // Whether the frames where straight pieces meet lie on the even movement from `start` to `end`, as closely as keys
  // are written; between them the path is straight, so it is never further off than at these frames.
  const even = (start: number, end: number, joints: number[]): boolean => {
    const { v, spin } = pieceOf(start, end)
    return joints.every((f) => {
      const t = (f - start) / fps
      return (
        s.at(id, f).distanceTo(s.at(id, start).clone().addScaledVector(v, t)) <= KEY_SLIP / 2 &&
        Math.abs(s.yaw(id, f) - s.yaw(id, start) - spin * t) <= KEY_TURN_SLIP / 2
      )
    })
  }
  // Straight pieces joined while they lie on one even movement; a fall is left in its pieces, whose speed really
  // changes.
  const endOf = (start: number): number => {
    let end = straight(start)
    if (pieceOf(start, end).falling) return end
    const joints = [end]
    while (alone[end]) {
      const next = straight(end)
      if (pieceOf(end, next).falling || !even(start, next, joints)) break
      end = next
      joints.push(end)
    }
    return end
  }

  for (let start = 0; start < alone.length;) {
    if (!alone[start]) {
      energyLeft = spinLeft = Infinity
      start++
      continue
    }
    const end = endOf(start)
    const { v, spin, seconds, falling } = pieceOf(start, end)
    const [along, rise, turning] = [Math.hypot(v.x, v.z), Math.abs(v.y), Math.abs(spin)]
    const high = (heightEnergy(start) + heightEnergy(end)) / 2
    // Keys are rounded and sit on whole frames, so a falling thing can be a frame's travel off: what it can have had
    // and the least it really has are both taken that far.
    const slip = KEY_SLIP / seconds
    const riseSlip = falling ? Math.max(world.tolerance, rise / fps) / seconds : slip
    const fallSlack = falling ? (pull * Math.min(seconds, FALL_KEY_SECONDS)) ** 2 / 8 + (pull * KEY_SLIP) / 2 : 0
    const had = ((along + slip) ** 2 + (rise + riseSlip) ** 2) / 2 + high + fallSlack
    const least = (Math.max(0, along - slip) ** 2 + Math.max(0, rise - riseSlip) ** 2) / 2 + high - fallSlack
    for (let f = start; f < end; f++) {
      if (least > energyLeft + ENERGY_SLACK) speeding[f] = { measured: v.length(), limit: Math.sqrt(Math.max(0, 2 * (energyLeft - high))) }
      if (turning - KEY_TURN_SLIP / seconds > spinLeft + SPIN_SLACK) spinning[f] = { measured: turning, limit: spinLeft }
    }
    // Landing loses what is lost in the bounce, which is not keyed; what it has is read again on the way up.
    if (!falling || v.y * s.up >= 0 || airborne[end]) energyLeft = Math.min(energyLeft, had)
    spinLeft = Math.min(spinLeft, turning)
    start = end
  }
  return { speeding, spinning }
}

// Who changes a thing, with which hand, for how long and from how near.
function checkChangesOfState({ fps, scene, world }: PhysicsInput, s: PhysicsScene, report: Report): void {
  const last = s.everyFrame.length - 1
  for (const o of Object.values(scene.tracks).flat()) {
    if (o.op !== 'change_state') continue
    // A change may end, or even start, on the scene's end, one past its last frame.
    const span = { startFrame: Math.min(o.startFrame, last), endFrame: Math.min(o.endFrame, last) }
    const { actor } = o
    if (actor === undefined) report('nobody', o.entityId, span)
    else if (!o.hands) report('noHands', o.entityId, { ...span, otherId: actor })
    const seconds = (o.endFrame - o.startFrame) / fps
    if (seconds < world.minStateChangeSeconds - 1e-6) report('tooQuick', o.entityId, { ...span, measured: seconds, limit: world.minStateChangeSeconds })
    if (actor === undefined) continue
    const { reach } = s.limitsOf(actor)
    const gaps = s.everyFrame.slice(span.startFrame, span.endFrame + 1).map((f) => (s.root(o.entityId, f) === actor ? 0 : s.gapTo(actor, o.entityId, f)))
    for (const r of runs(gaps.map((g) => (g > reach ? g : null))))
      report('outOfReach', o.entityId, {
        otherId: actor,
        startFrame: span.startFrame + r.start,
        endFrame: span.startFrame + r.end,
        measured: r.worst,
        limit: reach,
      })
  }
}

// People who come down onto a seat from beside it go through it, which the overlap of a body and its seat hides.
function checkSitting({ scene }: PhysicsInput, s: PhysicsScene, report: Report): void {
  for (const id of s.ids.filter(s.isPerson))
    for (const o of scene.tracks[id] ?? [])
      if (
        o.op === 'play_clip' &&
        o.on &&
        o.startFrame < scene.lengthFrames &&
        s.restingOn(id, Math.min(o.startFrame + o.frames, scene.lengthFrames) - 1) === o.on.entityId &&
        !s.satDownRightly(id, o.startFrame)
      )
        report('fromAside', id, { otherId: o.on.entityId, startFrame: o.startFrame, endFrame: Math.min(o.startFrame + o.frames, scene.lengthFrames) - 1 })
}

// Bodies in each other and in the room, on a frame or on the way from one frame to the next.
function checkOverlaps({ shapes, room, world: { gravity, tolerance } }: PhysicsInput, s: PhysicsScene, report: Report): void {
  // Open space has no walls or ceiling; the ground is left to `support`.
  const walls = room ? wallSolids(room) : []
  // The surface things rest on is left to `support`.
  if (room && gravity >= 0) walls.push(ceilingSolid(room))
  if (room && gravity <= 0) walls.push(floorSolid(room))
  const last = s.everyFrame.length - 1
  // In somebody's hands, on their back or in what they carry: people have no arms here, so it reaches into them and
  // into what they stand at. A thing attached to another that nobody carries is as solid as any.
  const carried = (id: string, f: number): boolean => !s.isPerson(id) && s.heldBy(id, f) !== null && s.isPerson(s.root(id, f))
  const tooDeep = (d: number): number | null => (d > tolerance + 1e-4 ? d : null)
  // Whether `id` goes into one of `others` on the way to the next frame. `drift` is the thing the others
  // are, when it moves too.
  // Where `id` goes on the way to the next frame, seen from `drift`; null when the frames' own check already covers it.
  const stepOf = (id: string, f: number, drift?: string): Vector3 | null => {
    if (f === last || (s.solid(id, f) === s.solid(id, f + 1) && (drift === undefined || s.solid(drift, f) === s.solid(drift, f + 1)))) return null
    // What is taken or put down on this step goes by hand, not in a straight line, and time left out goes no way at all.
    if ([id, drift].some((i) => i !== undefined && (s.heldBy(i, f) || s.heldBy(i, f + 1) || s.leftOut(i, f)))) return null
    const to = s.solid(id, f + 1).position.clone()
    if (drift !== undefined) to.sub(s.solid(drift, f + 1).position).add(s.solid(drift, f).position)
    // Neither frame is in deeper than the tolerance, and depth changes no faster than the body moves, so a step shorter
    // than twice the tolerance cannot go deeper than that on the way either.
    return to.distanceTo(s.solid(id, f).position) > 2 * tolerance ? to : null
  }
  const passes = (id: string, f: number, others: Solid[], drift?: string): boolean => {
    const to = stepOf(id, f, drift)
    return to !== null && others.some((o) => passesInto(s.solid(id, f), to, o, tolerance))
  }
  // Overlaps that show on a frame, and passages that show on none: one that also shows is told once, as an overlap.
  const tell = (details: [ProblemDetail, ProblemDetail], id: string, depths: (number | null)[], passed: boolean[], other: { otherId?: string }): void => {
    for (const r of runs(depths)) report(details[0], id, { ...other, startFrame: r.start, endFrame: r.end, measured: r.worst, limit: tolerance })
    for (const r of runs(passed.map((p, f) => (p && depths[f] === null && (depths[f + 1] ?? null) === null ? 0 : null))))
      report(details[1], id, { ...other, startFrame: r.start, endFrame: Math.min(r.end + 1, last) })
  }

  // Where each body is between a frame and the next, and over the whole scene: most pairs never come near each other.
  const ways = Object.fromEntries(
    s.ids.map((id) => [
      id,
      s.everyFrame.map((f) =>
        s
          .solid(id, f)
          .bounds.clone()
          .union(s.solid(id, Math.min(f + 1, last)).bounds),
      ),
    ]),
  )
  const whole = Object.fromEntries(s.ids.map((id) => [id, ways[id]!.reduce((all, way) => all.union(way), new Box3())]))

  for (const [i, a] of s.ids.entries()) {
    if (!shapes[a]!.fixed) {
      const depths = s.everyFrame.map((f) => (carried(a, f) ? null : tooDeep(Math.max(...walls.map((w) => s.depthBetween(s.solid(a, f), w))))))
      tell(
        ['overlapsRoom', 'throughRoom'],
        a,
        depths,
        s.everyFrame.map((f) => !carried(a, f) && passes(a, f, walls)),
        {},
      )
    }
    for (const b of s.ids.slice(i + 1)) {
      if ((shapes[a]!.fixed && shapes[b]!.fixed) || !whole[a]!.intersectsBox(whole[b]!)) continue
      const near = s.everyFrame.map((f) => ways[a]![f]!.intersectsBox(ways[b]![f]!))
      // Two that belong together: one carries the other, one sits on the other, or one is a step for the other.
      const known: (boolean | undefined)[] = []
      const together = (f: number): boolean =>
        (known[f] ??=
          carried(a, f) ||
          carried(b, f) ||
          s.root(a, f) === s.root(b, f) ||
          s.clipAt(a, f)?.on?.entityId === b ||
          s.clipAt(b, f)?.on?.entityId === a ||
          s.isStepFor(a, b, f) ||
          s.isStepFor(b, a, f))
      const depths = s.everyFrame.map((f) => {
        if (!near[f]) return null
        const deep = tooDeep(s.depthBetween(s.solid(a, f), s.solid(b, f)))
        return deep === null || together(f) ? null : deep
      })
      const passed = s.everyFrame.map(
        (f) =>
          near[f]! &&
          (stepOf(a, f, b) !== null || stepOf(b, f, a) !== null) &&
          !together(f) &&
          !together(Math.min(f + 1, last)) &&
          (passes(a, f, [s.solid(b, f)], b) || passes(b, f, [s.solid(a, f)], a)),
      )
      // The report is about the one who can be moved away: a person first, then a thing not fixed to the building.
      const weight = (id: string): number => (s.isPerson(id) ? 0 : shapes[id]!.fixed ? 2 : 1)
      const [entityId, otherId] = weight(b) < weight(a) ? [b, a] : [a, b]
      tell(['overlapsThing', 'throughThing'], entityId, depths, passed, { otherId })
    }
  }
}
