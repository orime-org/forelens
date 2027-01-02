// What the people of the preview can do beside walking, sitting, standing, crouching and lying: movements of Quaternius'
// Universal Animation Library 1 and 2 (CC0), cut out by scripts/pick-acts.mjs into engine/assets/acts.glb. Every person
// has them, whatever the prefab lists; a clip the prefab lists under the same name stays the prefab's own.

export interface Act {
  // For the agents: what is seen, with which hand.
  words: string
  // `over`: done while standing, walking or sitting, and leaves that as it is. `floor`: takes the whole body down or up
  // again, and the body stays as it ends until another clip starts.
  kind: 'over' | 'floor'
  // Once through at its own speed; one that `loops` goes on for as long as it is written.
  seconds: number
  loops?: true
  // Part of standing height the body ends at.
  height?: number
  // The second at which it lands: the fist is out, the thing leaves the hand.
  lands?: number
  // Which hands it moves; what such a hand holds goes along with it, the other goes on holding.
  hands?: 'right' | 'both'
  // It has steps of its own, taken when the person stands.
  legs?: true
}

export const ACTS = {
  phone: { words: 'talks on a phone held to the ear with the right hand', kind: 'over', seconds: 2.93, loops: true, hands: 'right' },
  'fold-arms': { words: 'stands or sits with folded arms', kind: 'over', seconds: 2.5, loops: true, hands: 'both' },
  drink: { words: 'brings what is in the right hand to the mouth and down again: drinks, eats, smokes', kind: 'over', seconds: 1.33, hands: 'right' },
  point: {
    words: 'stretches the right arm out forward and back again: points, presses a button, hands something over',
    kind: 'over',
    seconds: 2,
    hands: 'right',
  },
  'shake-head': { words: 'shakes the head slowly', kind: 'over', seconds: 2.5, loops: true },
  'thumbs-up': { words: 'shows a thumb up', kind: 'over', seconds: 2.5, hands: 'right' },
  carry: { words: 'carries something large before the body with both arms', kind: 'over', seconds: 2, loops: true, hands: 'both' },
  'hold-up': { words: 'holds a light or a picture up in front with the right hand', kind: 'over', seconds: 1.27, loops: true, hands: 'right' },
  steer: { words: 'has both hands on a steering wheel, mostly after sit', kind: 'over', seconds: 1.67, loops: true, hands: 'both' },
  aim: { words: 'aims a pistol with both hands', kind: 'over', seconds: 1.67, loops: true, hands: 'both' },
  shoot: { words: 'fires it once, with the recoil', kind: 'over', seconds: 0.63, lands: 0.03, hands: 'both' },
  punch: { words: 'one straight punch with the right fist', kind: 'over', seconds: 1, lands: 0.27, hands: 'both', legs: true },
  swing: { words: 'swings what is in the right hand once, a sword, a stick, a bat', kind: 'over', seconds: 1.53, lands: 0.41, hands: 'right', legs: true },
  chop: {
    words: 'strikes down with what is in the right hand again and again: an axe, a hammer',
    kind: 'over',
    seconds: 0.97,
    loops: true,
    hands: 'right',
    legs: true,
  },
  throw: { words: 'throws what is in the right hand overarm', kind: 'over', seconds: 1.33, lands: 0.35, hands: 'right', legs: true },
  'get-hit': { words: 'is struck and jerks back, and stays standing', kind: 'over', seconds: 0.33, legs: true },
  push: { words: 'leans into something heavy with both hands', kind: 'over', seconds: 2.67, loops: true, hands: 'both', legs: true },
  dance: { words: 'dances on the spot', kind: 'over', seconds: 1, loops: true, hands: 'both', legs: true },
  'lean-on-rail': {
    words: 'leans with the forearms on a railing or a counter about 1 m high right in front',
    kind: 'over',
    seconds: 2.5,
    loops: true,
    hands: 'both',
    legs: true,
  },
  'bend-down': { words: 'bends down over something low and straightens up again', kind: 'over', seconds: 1.37, legs: true },
  fall: { words: 'staggers, falls on the back and stays there', kind: 'floor', seconds: 1.75, height: 0.25, hands: 'both' },
  'knocked-down': { words: 'is thrown on the back by a blow and stays there', kind: 'floor', seconds: 0.83, height: 0.25, hands: 'both' },
  'get-up': { words: 'gets up from lying on the back, after fall, knocked-down or lie', kind: 'floor', seconds: 1.53, hands: 'both' },
  kneel: {
    words: 'kneels on one knee and works with both hands on something on the ground',
    kind: 'floor',
    seconds: 6,
    loops: true,
    height: 0.58,
    hands: 'both',
  },
  crouch: { words: 'squats down', kind: 'floor', seconds: 2.93, loops: true, height: 0.58 },
  lie: { words: 'lies on the back', kind: 'floor', seconds: 1, loops: true, height: 0.25 },
} satisfies Record<string, Act>

export type ActName = keyof typeof ACTS
export const actOf = (clip: string): Act | undefined => (ACTS as Record<string, Act>)[clip]

// What a person is beside their prefab: the acts, and how low the ones that go to the floor leave them.
export function withActs<
  E extends { kind: string; clips: string[] },
  S extends { body?: string | undefined; size: [number, number, number]; clipHeights?: Record<string, number> | undefined },
>(entity: E, shape: S): { entity: E & { acts?: string[] }; shape: S } {
  if (entity.kind !== 'character' || shape.body === 'box') return { entity, shape }
  const acts = Object.keys(ACTS).filter((name) => !entity.clips.includes(name))
  const low = acts.flatMap((a) => (actOf(a)!.height ? [[a, Math.round(shape.size[1] * actOf(a)!.height! * 100) / 100]] : []))
  return { entity: { ...entity, acts }, shape: { ...shape, clipHeights: { ...Object.fromEntries(low), ...shape.clipHeights } } }
}
// Whether a clip leaves the way somebody stands, walks or sits as it is.
export const isOver = (who: { acts?: string[] | undefined } | undefined, clip: string): boolean =>
  who?.acts?.includes(clip) === true && actOf(clip)!.kind === 'over'
