import type { Vec3 } from './operations.js'
import type { Shape } from './prefab.js'

// How a body gets onto a thing it sits or lies on, and off it again. A chair is sat on from its front with the back to
// it, a bed is got onto from its nearest side; both the frames worked out from a written action (timing.ts) and the
// physics check take the place from here.

interface Stand {
  position: Vec3
  yawDeg: number
}
export interface Onto {
  // The place on the thing, with the feet's height kept.
  on: Stand
  // The place on the floor in front of it, with the back to it.
  before: Stand
}

// Room between the body and the thing's edge.
const GAP = 0.03
// How far from the place in front someone may be and still sit down from there, and how far from the place on the
// thing they count as being on it.
export const AT_PLACE = 0.1

export const turnedBy = (v: Vec3, deg: number): Vec3 => {
  const r = (deg * Math.PI) / 180
  return [v[0] * Math.cos(r) + v[2] * Math.sin(r), v[1], -v[0] * Math.sin(r) + v[2] * Math.cos(r)]
}
const flat = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[2] - b[2])
export const radiusOf = (body: Shape): number => Math.min(body.size[0], body.size[2]) / 2

export function ontoOf(person: Stand, body: Shape, thing: Stand, shape: Shape, point: string): Onto {
  const at = shape.attachPoints[point]!
  const [w, , d] = shape.size
  const inWorld = (v: Vec3): Vec3 => {
    const t = turnedBy(v, thing.yawDeg)
    return [thing.position[0] + t[0], person.position[1], thing.position[2] + t[2]]
  }
  const facing = at.rotationDeg[1]
  // Sides are counted in the thing's own directions, 0 being its front.
  const sides = (point === 'seat' ? [facing] : [0, 90, 180, 270]).map((side) => {
    const [x, , z] = turnedBy([0, 0, 1], side)
    const edge = Math.abs(x) * (w / 2) + Math.abs(z) * (d / 2) - (at.position[0] * x + at.position[2] * z)
    const out = edge + radiusOf(body) + GAP
    return { position: inWorld([at.position[0] + x * out, 0, at.position[2] + z * out]), yawDeg: thing.yawDeg + side }
  })
  const before = sides.reduce((a, b) => (flat(b.position, person.position) < flat(a.position, person.position) ? b : a))
  return { on: { position: inWorld([at.position[0], 0, at.position[2]]), yawDeg: thing.yawDeg + facing }, before }
}

export const isAt = (person: Stand, place: Stand): boolean => flat(person.position, place.position) < AT_PLACE

// The way to the place in front of a thing, round the thing where it stands in between.
export function pathRound(from: Vec3, to: Vec3, body: Shape, thing: Stand, shape: Shape): Vec3[] {
  const [hx, hz] = [shape.size[0] / 2 + radiusOf(body), shape.size[2] / 2 + radiusOf(body)]
  const inside = (p: Vec3): boolean => {
    const [x, , z] = turnedBy([p[0] - thing.position[0], 0, p[2] - thing.position[2]], -thing.yawDeg)
    return Math.abs(x) < hx && Math.abs(z) < hz
  }
  const clear = (a: Vec3, b: Vec3): boolean => {
    const n = Math.ceil(flat(a, b) / 0.05)
    return Array.from({ length: n }, (_, i) => (i + 1) / n).every((u) => !inside([a[0] + (b[0] - a[0]) * u, a[1], a[2] + (b[2] - a[2]) * u]))
  }
  const corners = [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ].map(([x, z]): Vec3 => {
    const t = turnedBy([x! * (hx + 2 * GAP), 0, z! * (hz + 2 * GAP)], thing.yawDeg)
    return [thing.position[0] + t[0], from[1], thing.position[2] + t[2]]
  })
  const ways: Vec3[][] = [
    [from, to],
    ...corners.map((c) => [from, c, to]),
    ...corners.flatMap((c, i) => [1, 3].map((n) => [from, c, corners[(i + n) % 4]!, to])),
  ]
  const long = (way: Vec3[]): number => way.slice(1).reduce((sum, p, i) => sum + flat(way[i]!, p), 0)
  // Someone already inside its outline, or shut in, goes straight; the check then says what they walk through.
  return ways.filter((way) => way.slice(1).every((p, i) => clear(way[i]!, p))).sort((a, b) => long(a) - long(b))[0] ?? [from, to]
}
