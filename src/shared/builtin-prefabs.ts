import type { Prefab } from './scene-file.js'

// The white models every project starts with, one per kind of thing the asset library lists (people, furniture,
// buildings, other), at real size in metres. People are pillars by design: a figure with limbs gets its stiff motion
// copied by the video model, while a pillar only says where someone is, where they face and how tall they are.
// Props are boxes of their real size, which is enough for the video model to read their scale. The preview the user
// watches draws both as what they are (engine/people.ts, engine/props.ts).

// A person faces +Z, so their right is -X.
const hands = (height: number): Prefab['attachPoints'] => ({
  hand_l: { position: [0.25, height * 0.55, 0.2], rotationDeg: [0, 0, 0] },
  hand_r: { position: [-0.25, height * 0.55, 0.2], rotationDeg: [0, 0, 0] },
})
// People stroll at about 0.5 m/s and walk briskly at about 2.1 m/s.
const WALK = { walk: [0.5, 2.1] as [number, number] }
const person = (size: [number, number, number]): Prefab => ({
  kind: 'character',
  clips: ['walk', 'sit', 'stand'],
  states: [],
  size,
  attachPoints: hands(size[1]),
  // Seated, the head is at about 0.73 of standing height.
  clipHeights: { sit: Math.round(size[1] * 0.73 * 100) / 100 },
  clipSpeeds: WALK,
})
const prop = (size: [number, number, number], extra: Partial<Prefab> = {}): Prefab => ({
  kind: 'prop',
  clips: [],
  states: [],
  attachPoints: {},
  size,
  ...extra,
})
const top = (height: number): Prefab['attachPoints'] => ({ top: { position: [0, height, 0], rotationDeg: [0, 0, 0] } })
const seat = (height: number): Prefab['attachPoints'] => ({ seat: { position: [0, height, 0], rotationDeg: [0, 0, 0] } })

export const BUILT_IN_PREFABS: Record<string, Prefab> = {
  // People
  man: person([0.5, 1.75, 0.3]),
  woman: person([0.45, 1.62, 0.28]),
  child: person([0.35, 1.2, 0.22]),
  // Furniture
  table: prop([1.2, 0.75, 0.7], { attachPoints: top(0.75) }),
  desk: prop([1.4, 0.75, 0.7], { attachPoints: top(0.75) }),
  chair: prop([0.5, 0.45, 0.5], { attachPoints: seat(0.45) }),
  sofa: prop([2.0, 0.85, 0.9], { attachPoints: seat(0.45) }),
  bed: prop([1.6, 0.55, 2.0], { attachPoints: top(0.55) }),
  cabinet: prop([0.8, 1.8, 0.45]),
  shelf: prop([1.0, 2.0, 0.35]),
  lamp: prop([0.2, 0.45, 0.2]),
  'floor-lamp': prop([0.35, 1.6, 0.35]),
  door: prop([0.9, 2.1, 0.05], { attachPoints: { hinge: { position: [-0.45, 0, 0], rotationDeg: [0, 0, 0] } }, fixed: true }),
  window: prop([1.2, 1.2, 0.08], { fixed: true }),
  screen: prop([1.2, 0.7, 0.08], { fixed: true }),
  // Buildings
  wall: prop([4, 3, 0.2], { fixed: true }),
  column: prop([0.5, 3, 0.5], { fixed: true }),
  counter: prop([2, 1.05, 0.6], { attachPoints: top(1.05), fixed: true }),
  stairs: prop([1.2, 1.5, 3], { fixed: true }),
  // Other
  // Vehicles go the way they face, +Z.
  car: prop([1.8, 1.5, 4.5], { mover: 'vehicle' }),
  bicycle: prop([0.6, 1.05, 1.75], { mover: 'vehicle' }),
  bag: prop([0.35, 0.3, 0.15]),
  box: prop([0.4, 0.3, 0.3]),
  cup: prop([0.08, 0.1, 0.08]),
  phone: prop([0.075, 0.15, 0.008]),
  letter: prop([0.21, 0.01, 0.15], { states: ['folded', 'open'], stateSizes: { folded: [0.105, 0.01, 0.15], open: [0.21, 0.002, 0.15] }, stateSeconds: 1.25 }),
}
