import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readingSample } from '../../shared/samples/reading.js'
import type { Judge } from '../judging.js'
import { claimsOf } from '../scene-claims.js'
import { castIn } from '../white-review.js'
import { brokenChanges, changesOf, reviewScene, shotSize } from '../scene-review.js'

let root: string
beforeEach(() => void (root = mkdtempSync(join(tmpdir(), 'review-'))))
afterEach(() => rmSync(root, { recursive: true }))

const numbers = (message: string): number[] => {
  const only = /new or different: ([\d, ]+)/.exec(message)?.[1]
  return only ? only.split(', ').map(Number) : [...message.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]))
}
const work = (judge: Judge, mark = 'aaaaaaaa', bundle = readingSample()) =>
  reviewScene({
    root,
    sceneId: 'reading',
    title: 'Reading',
    mark,
    bundle,
    meant: [],
    planned: ['Lin reads'],
    looks: ['Chair: chair.png'],
    judge,
    pictures: async (frames) => [`${frames.length}.jpg`],
  })
const everythingHolds: Judge = async (_, message, { take }) => void take({ verdicts: numbers(message).map((n) => ({ n, found: 'a hand', holds: true })) })

describe('the changes of a scene', () => {
  it('names everything that moves, sits, is taken, opened or reached for, and whose hand is on it', () => {
    const texts = changesOf(readingSample()).changes.map((c) => c.text.split('\n')[0]!)
    const has = (pattern: RegExp): boolean => texts.some((t) => pattern.test(t))
    expect(has(/Door \(door\) changes place or turns\. Mei \(mei\)'s hand is on it in frames/)).toBe(true)
    expect(has(/Lin \(lin\) changes height/)).toBe(true)
    expect(has(/Letter \(letter\), held by nobody until then, is now held by Lin \(lin\) \(hand_r\)/)).toBe(true)
    expect(has(/Letter \(letter\) becomes "open", by Lin/)).toBe(true)
    expect(has(/Lin \(lin\) reaches with hand_r for Letter/)).toBe(true)
  })
})

describe('what hangs on a thing', () => {
  it('is asked what holds it, once for as long as it hangs', () => {
    const b = readingSample()
    b.shapes['chair'] = {
      ...b.shapes['chair']!,
      attachPoints: { ...b.shapes['chair']!.attachPoints, back: { position: [0, 0.7, -0.4], rotationDeg: [0, 0, 0] } },
    }
    b.scene.tracks = { letter: [{ op: 'attach', entityId: 'letter', to: { entityId: 'chair', point: 'back' }, startFrame: 0, endFrame: 48 }] }
    const asked = changesOf(b).changes.filter((c) => c.text.includes('What holds it there?'))
    expect(asked).toHaveLength(1)
    expect(asked[0]!.text).toMatch(/^frames 0-47 .*Letter \(letter\) stays up on .*\(chair\) with nothing under it/)
  })

  it('asks of each thing that is only said to be so whether it is, but not of what the user settled', async () => {
    const b = readingSample()
    b.shapes['lamp'] = { ...b.shapes['lamp']!, fixed: true }
    b.scene.startState.transforms['lamp'] = { position: [0, 1.6, 0], yawDeg: 0 }
    b.shapes['mei'] = {
      ...b.shapes['mei']!,
      limits: { reach: 3 },
      attachPoints: { ...b.shapes['mei']!.attachPoints, back: { position: [0, 1, -0.3], rotationDeg: [0, 0, 0] } },
    }
    b.scene.tracks = { letter: [{ op: 'attach', entityId: 'letter', to: { entityId: 'mei', point: 'back' }, startFrame: 0, endFrame: 48 }] }
    b.world = { ...b.world, gravity: 1.62 }
    b.waivers = [
      { id: 'w', rule: 'untouched', entityId: 'door', startFrame: 0, endFrame: 48, reason: 'a draught' },
      { id: 'x', rule: 'untouched', entityId: 'chair', startFrame: 0, endFrame: 48, reason: 'a ghost', by: 'user' },
    ]
    const texts = claimsOf(b).map((c) => c.text)
    const has = (pattern: RegExp): number => texts.filter((t) => pattern.test(t)).length
    expect(has(/Lamp \(lamp\) is said to be fixed to the building.* It touches nothing/)).toBe(1)
    expect(has(/Mei \(mei\) is given limits of its own.*reach 3 \(for others here: reach 0\.9/)).toBe(1)
    expect(has(/^frames 0-47 .*Letter \(letter\) is said to stay on Mei \(mei\) at the point "back"/)).toBe(1)
    expect(has(/Door \(door\) \(untouched\), and it was let pass for this reason: "a draught"/)).toBe(1)
    expect(has(/a world of its own.*gravity 1\.62 \(the real one: 9\.81\)/)).toBe(1)
    expect(texts).toHaveLength(5)
    expect(claimsOf(readingSample())).toEqual([])
  })

  it('has the judge ask them first, with the base pictures', async () => {
    let asked = ''
    await reviewScene({
      root,
      sceneId: 'reading',
      title: 'Reading',
      mark: 'aaaaaaaa',
      bundle: readingSample(),
      meant: ['a ghost shuts the door'],
      planned: [],
      looks: ['Chair: chair.png'],
      judge: async (i, message, t) => ((asked = message), everythingHolds(i, message, t)),
      pictures: async () => [],
    })
    expect(asked).toMatch(/\n- Chair: chair\.png\n/)
    expect(asked).toMatch(/\n1\. Said by whoever built the scene.*"a ghost shuts the door"/)
  })
})

describe('a hand on a door', () => {
  // The door shut across the middle of the picture, Mei on one side of it, and the camera looking at it along z.
  const said = (camera: number, handle: number, glass: boolean): string => {
    const b = readingSample()
    b.shapes['door'] = {
      ...b.shapes['door']!,
      size: [0.9, 2.1, 0.05],
      glass,
      look: 'door',
      attachPoints: { ...b.shapes['door']!.attachPoints, handle: { position: [0.3, 1, handle], rotationDeg: [0, 0, 0] } },
    }
    b.scene.startState.transforms['door'] = { position: [0, 0, 0], yawDeg: 0 }
    b.scene.startState.transforms['mei'] = { position: [0.2, 0, -0.4], yawDeg: 0 }
    b.scene.tracks = {
      mei: [{ op: 'reach', entityId: 'mei', limb: 'hand_l', target: { entityId: 'door', point: 'handle' }, startFrame: 0, frames: 30, onFrame: 10 }],
    }
    b.cameras = b.cameras.map(({ id, sensor }) => ({ id, sensor, position: [0, 1.4, camera], target: [0, 1, 0], focalLength: 24 }))
    b.room = null
    const { contacts } = changesOf(b)
    expect(contacts).toHaveLength(1)
    return contacts[0]!
  }

  it('is told with its side, and with what the camera sees it behind', () => {
    expect(said(3, -0.07, true)).toMatch(
      /hand_l on Door \(door\) \(handle\): frames 10-30 .* on the side of it where Mei \(mei\) is; the camera sees it behind Door \(door\) \(glass\)\.$/,
    )
    expect(said(3, 0.07, true)).toMatch(/on the side of it away from Mei \(mei\); nothing between it and the camera\.$/)
    expect(said(-3, 0.07, false)).toMatch(/away from Mei \(mei\); the camera sees it behind .*Door \(door\)\.$/)
    expect(said(3, -0.07, false)).toMatch(/the camera sees it behind Door \(door\)\.$/)
  }, 20_000)
})

describe('which way somebody turns', () => {
  // Mei faces along +z, towards or away from a camera on that axis: her left is +x.
  const said = (camera: number, track: unknown[]): string => {
    const b = readingSample()
    b.scene.startState.transforms['mei'] = { position: [0, 0, 0], yawDeg: 0 }
    b.scene.tracks = { mei: track as never }
    b.cameras = b.cameras.map(({ id, sensor }) => ({ id, sensor, position: [0, 1.4, camera], target: [0, 1, 0], focalLength: 24 }))
    b.room = null
    return changesOf(b).turns.join('\n')
  }
  const turn = (from: number, to: number): unknown => ({
    op: 'move',
    entityId: 'mei',
    keys: [
      { frame: 0, position: [0, 0, 0], yawDeg: from },
      { frame: 20, position: [0, 0, 0], yawDeg: to },
    ],
  })

  it('is told by the shoulder it goes over and the side the camera then sees', () => {
    expect(said(4, [turn(0, 90)])).toMatch(
      /over the left shoulder, by 90°; the camera sees their face from the front.* before it, .*right side.* halfway round, and the right side of their face, turned to the right of/,
    )
    expect(said(-4, [turn(0, -90)])).toMatch(
      /over the right shoulder, by 90°; the camera sees only the back of their head.* before it, .* halfway round, and the right side of their face, turned to the right of/,
    )
  }, 20_000)

  it('is told of a head that turns on the shoulders, and not of one that hardly does', () => {
    const look = (x: number, z: number): unknown => ({
      op: 'reach',
      entityId: 'mei',
      limb: 'head',
      target: { position: [x, 1.5, z] },
      startFrame: 0,
      frames: 30,
    })
    expect(said(-4, [look(3, -1)])).toMatch(
      /the head turns on the shoulders to their own left, .* the left side of their face, turned to the left of the picture/,
    )
    expect(said(-4, [look(0.3, 3)])).toBe('')
  }, 20_000)

  it('takes a number that starts anew for the small turn it is', () => {
    expect(said(4, [turn(170, 190), { ...(turn(-170, -165) as object), keys: [{ frame: 21, position: [0, 0, 0], yawDeg: -170 }] }])).toBe('')
  }, 20_000)
})

describe('a look', () => {
  it('is no hand on what is looked at', () => {
    const b = readingSample()
    b.scene.tracks = {
      mei: [{ op: 'reach', entityId: 'mei', limb: 'head', target: { entityId: 'chair', point: 'seat' }, startFrame: 0, frames: 30 }],
      chair: [
        {
          op: 'move',
          entityId: 'chair',
          keys: [
            { frame: 0, position: [0, 0, 0], yawDeg: 0 },
            { frame: 20, position: [1, 0, 0], yawDeg: 0 },
          ],
        },
      ] as never,
    }
    const moved = changesOf(b).changes.find((c) => /\(chair\) changes place/.test(c.text))
    expect(moved?.text).toContain("Nobody's hand is on it")
  })
})

describe('who is in front of what', () => {
  // A chair in the middle, Mei on one side of it, seen along z.
  const said = (camera: number): string[] => {
    const b = readingSample()
    b.scene.startState.transforms['chair'] = { position: [0, 0, 0], yawDeg: 0 }
    b.scene.startState.transforms['mei'] = { position: [0, 0, 0.6], yawDeg: 0 }
    b.scene.tracks = {}
    b.cameras = b.cameras.map(({ id, sensor }) => ({ id, sensor, position: [0, 1.4, camera], target: [0, 1, 0], focalLength: 24 }))
    b.room = null
    return changesOf(b).covers.filter((c) => /\(mei\)/.test(c) && /\(chair\)/.test(c))
  }

  it('is told for every shot as the camera sees it', () => {
    const near = said(4)
    expect(near).toHaveLength(readingSample().cut.shots.length)
    for (const c of near) expect(c).toMatch(/^shot \d, frames .*\(mei\) is nearer the camera than .*\(chair\) and stands before \d+% of it\.$/)
    for (const c of said(-4)) expect(c).toMatch(/\(chair\) is nearer the camera than .*\(mei\)/)
  })
})

describe('a cut to the other side of two people', () => {
  // Mei and somebody else face each other across x; the cameras of the two shots stand at these z.
  const said = (first: number, second: number): string[] => {
    const b = readingSample()
    const [one, two] = b.cut.shots
    b.scene.entities['ann'] = b.scene.entities['mei']!
    b.shapes['ann'] = b.shapes['mei']!
    b.scene.startState.transforms['mei'] = { position: [-0.6, 0, 0], yawDeg: 90 }
    b.scene.startState.transforms['ann'] = { position: [0.6, 0, 0], yawDeg: -90 }
    b.scene.tracks = {}
    b.room = null
    const [{ sensor }] = b.cameras as [(typeof b.cameras)[0]]
    b.cameras = [first, second].map((z, i) => ({ id: `c${i}`, sensor, position: [0.2, 1.4, z], target: [0, 1, 0], focalLength: 24 }))
    b.cut.shots = [
      { ...one!, cameraId: 'c0' },
      { ...two!, cameraId: 'c1' },
    ]
    return changesOf(b).changes.flatMap((c) => (c.text.includes('other side of them') ? [c.text] : []))
  }

  it('is a change of its own, and one on the same side is none', () => {
    expect(said(5, 4)).toEqual([])
    expect(said(5, -4)).toHaveLength(1)
    expect(said(5, -4)[0]).toMatch(/\(mei\) is to the left of .*ann.* in the picture before it and to the right after it/)
  })
})

describe('where somebody is from what is near them', () => {
  // The chair in the middle, Mei to one side of it and nearer a camera at +z, a table beyond her.
  const said = (camera: number): string[] => {
    const b = readingSample()
    b.scene.startState.transforms['chair'] = { position: [0, 0, 0], yawDeg: 0 }
    b.scene.startState.transforms['mei'] = { position: [0.5, 0, 0.5], yawDeg: 0 }
    b.scene.tracks = {}
    b.cameras = b.cameras.map(({ id, sensor }) => ({ id, sensor, position: [0, 1.4, camera], target: [0, 1, 0], focalLength: 24 }))
    b.room = null
    return changesOf(b).relations.filter((c) => /\(mei\) from .*\(chair\)/.test(c))
  }

  it('is told across the picture, in depth and in height, for every shot', () => {
    expect(said(4)).toHaveLength(readingSample().cut.shots.length)
    for (const c of said(4))
      expect(c).toMatch(
        /as the camera sees it: to the right of it in the picture; nearer the camera than it; the top of them higher than its seat.*in depth 0\.50 m, in height \d\.\d+ m\)\. They face towards the camera\.$/,
      )
  })

  it('turns round with the camera', () => {
    for (const c of said(-4)) expect(c).toMatch(/to the left of it in the picture; farther from the camera than it; .*They face away from the camera\.$/)
  })
})

describe('how large somebody is in the picture', () => {
  it('has the name of the shot size it is, and what is cut off', () => {
    expect(shotSize({ head: 46, feet: 64 })).toBe('extreme wide, all of them, 18% of its height, 46% free above the head and 36% below the feet')
    expect(shotSize({ head: 20, feet: 87 })).toMatch(/^wide, all of them, 67%/)
    expect(shotSize({ head: 3, feet: 97 })).toMatch(/^full shot, all of them/)
    expect(shotSize({ head: 10, feet: 135 })).toMatch(/^medium full, cut off below, 72% of them seen, 10% free/)
    expect(shotSize({ head: 10, feet: 210 })).toMatch(/^medium, cut off below, 45%/)
    expect(shotSize({ head: -10, feet: 700 })).toMatch(/^close-up, .*the top of the head cut off$/)
    expect(shotSize({ head: -200, feet: 90 })).toBe('cut off above, only the lower 31% of them seen')
  })

  it('is told for each shot, and larger from nearer', () => {
    const tall = (camera: number): number[] => {
      const b = readingSample()
      b.scene.startState.transforms['mei'] = { position: [0, 0, 0], yawDeg: 0 }
      b.scene.tracks = {}
      b.cameras = b.cameras.map(({ id, sensor }) => ({ id, sensor, position: [0, 1, camera], target: [0, 1, 0], focalLength: 24 }))
      b.room = null
      return changesOf(b).framed.flatMap((c) => /\(mei\) is in the picture: .* (\d+)% of its height/.exec(c)?.slice(1).map(Number) ?? [])
    }
    const [near, far] = [tall(5), tall(10)]
    expect(near).toHaveLength(readingSample().cut.shots.length)
    expect(far).toHaveLength(near.length)
    for (const [i, n] of near.entries()) expect(n / far[i]!).toBeCloseTo(2, 0)
  })
})

describe('whether somebody stands or sits', () => {
  it('tells the size as one camera sees it, when one is named', () => {
    const b = readingSample()
    for (const { id } of b.cameras) {
      const { framed } = changesOf(b, id)
      const whole = changesOf({ ...b, cut: { ...b.cut, shots: [{ shotId: 'only', startFrame: 0, cameraId: id }] } })
      expect(framed).toEqual(whole.framed)
      expect(framed.some((c) => c.startsWith('shot 2'))).toBe(false)
    }
    expect(changesOf(b).framed.some((c) => c.startsWith('shot 2'))).toBe(true)
  })

  it('is told of everyone seen in each shot, since a pillar does not show it', () => {
    const b = readingSample()
    const { framed } = changesOf(b)
    const bodies = framed.filter((c) => c.includes('stands or sits'))
    const who = (said: string[]): string[] => said.map((c) => `${/^shot \d+/.exec(c)![0]} ${/\((lin|mei)\)/.exec(c)![1]}`).toSorted()
    expect(who(bodies)).toEqual(who(framed.filter((c) => c.includes('how large'))))
    expect(bodies.join('\n')).toMatch(/\(lin\) stands.*sitting on .*\(chair\) from \d/)
    expect(bodies.join('\n')).toMatch(/\(mei\) stands.*: on their feet from its first frame to its last\./)
  })
})

describe('a cut that leaves out time', () => {
  it('is a change of its own, with where everyone was and is', () => {
    const b = readingSample()
    const cut = b.cut.shots[1]!.startFrame
    const at = b.scene.startState.transforms['lin']!
    b.scene.tracks['lin'] = [
      {
        op: 'move',
        entityId: 'lin',
        keys: [
          { frame: cut - 1, position: at.position, yawDeg: at.yawDeg },
          { frame: cut, position: [at.position[0] + 1.5, 0, at.position[2]], yawDeg: at.yawDeg },
        ],
      },
    ]
    const lin = changesOf(b)
      .changes.map((c) => c.text)
      .filter((t) => t.includes('(lin) is somewhere else') || t.includes('Lin (lin) changes place'))
    expect(lin).toEqual([expect.stringMatching(new RegExp(`^the cut at frame ${cut} .*leaves out time[^]*before: at[^]*after: at`))])
  })
})

describe('reviewing a scene', () => {
  it('says how it stands once every change is judged, for the scene as it is then', async () => {
    expect(brokenChanges(root, 'reading', 'aaaaaaaa')).toBeNull()
    expect(await work(everythingHolds)).toMatch(/Nothing keeps scene reading from going on.*a hand/s)
    expect(brokenChanges(root, 'reading', 'aaaaaaaa')).toBe(0)
    expect(brokenChanges(root, 'reading', 'bbbbbbbb')).toBeNull()
  })

  it('counts what does not hold, and has it judged again only when it comes as it was', async () => {
    const said = await work(
      async (_, message, { take }) =>
        void take({
          verdicts: numbers(message).map((n) =>
            n === 2
              ? { n, found: 'nothing', holds: false, weight: 'severe', noticed: 'It moves by itself.', mend: 'principle 1: move it later' }
              : { n, found: 'a hand', holds: true },
          ),
        }),
    )
    expect(said).toMatch(/^1 of the .*principle 1: move it later/s)
    expect(brokenChanges(root, 'reading', 'aaaaaaaa')).toBe(1)
    let asked: number[] = []
    await work(async (a, message, b) => {
      asked = numbers(message)
      return everythingHolds(a, message, b)
    })
    expect(asked).toEqual([2])
    expect(brokenChanges(root, 'reading', 'aaaaaaaa')).toBe(0)
  })

  it('does not stand as judged when changes were left out, and takes no fault without what would mend it', async () => {
    let answer = ''
    await expect(work(async (_, __, { take }) => void (answer = take({ verdicts: [{ n: 1, found: 'a hand', holds: true }] })))).rejects.toThrow(/not judged/)
    expect(answer).toMatch(/^Not judged yet: 2, 3/)
    expect(brokenChanges(root, 'reading', 'aaaaaaaa')).toBeNull()
    await expect(work(async (_, __, { take }) => void take({ verdicts: [{ n: 2, found: 'nothing', holds: false }] }))).rejects.toThrow(/say in mend/)
    await expect(work(async (_, __, { take }) => void take({ verdicts: [{ n: 2, found: 'nothing', holds: false, mend: 'later' }] }))).rejects.toThrow(
      /say in weight/,
    )
  }, 20_000)
})

describe('the actors of a white model', () => {
  it('are everybody of the film its cameras see, also when a name is the id itself', () => {
    const b = readingSample()
    const plays = (name: string): boolean => name === 'Lin' || name === 'lin'
    expect(castIn(b, plays)).toMatchObject([{ name: 'Lin' }])
    const same = castIn({ ...b, names: { ...b.names, lin: 'lin' } }, plays)
    expect(same).toMatchObject([{ name: 'lin' }])
    expect(same[0]!.facts.length).toBeGreaterThan(0)
  })
  it('hold the scene back beside what somebody else found, and only as it is now', () => {
    const own = (mark: string, broken: number, scene = 'reading'): void =>
      writeFileSync(
        join(root, '.forelens/reviews', `white-own-${scene}.json`),
        JSON.stringify({ stage: 'white', title: 'Reading', history: [], left: [], rounds: 0, verdicts: {}, mark, broken, scene, by: 'Lin' }),
      )
    mkdirSync(join(root, '.forelens/reviews'), { recursive: true })
    writeFileSync(
      join(root, '.forelens/reviews/reading.json'),
      JSON.stringify({ stage: 'white', title: 'Reading', history: [], left: [], rounds: 0, verdicts: {}, mark: 'now', broken: 0 }),
    )
    expect(brokenChanges(root, 'reading', 'now')).toBe(0)
    own('now', 2)
    own('before', 1, 'another')
    expect(brokenChanges(root, 'reading', 'now')).toBe(2)
    own('before', 0)
    expect(brokenChanges(root, 'reading', 'now')).toBeNull()
  })
})
