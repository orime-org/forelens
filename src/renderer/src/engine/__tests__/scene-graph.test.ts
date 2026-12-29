import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { evaluateFrame } from '../../../../shared/evaluate.js'
import { applyOperation, type Operation, type SceneData } from '../../../../shared/operations.js'
import { cosmeticsScene, readingScene } from '../../../../shared/__tests__/fixtures.js'
import { prototypeScene } from '../../../../shared/samples/prototype.js'
import { readingSample } from '../../../../shared/samples/reading.js'
import { WALLS, wallAt, type RoomBounds, type Wall } from '../../../../shared/room.js'
import { entityColors } from '../../../../shared/entity-colors.js'
import { applyFrame, buildSceneGraph, type Shapes } from '../scene-graph.js'

const readingShapes: Shapes = {
  lin: {
    size: [0.45, 1.65, 0.3],
    attachPoints: { hand_l: { position: [-0.25, 0.9, 0.2], rotationDeg: [0, 0, 0] }, hand_r: { position: [0.25, 0.9, 0.2], rotationDeg: [0, 0, 0] } },
  },
  letter: { size: [0.21, 0.01, 0.15], attachPoints: {} },
  chair: { size: [0.5, 0.9, 0.5], attachPoints: { seat: { position: [0, 0.45, 0], rotationDeg: [0, 0, 0] } } },
}
const cosmeticsShapes: Shapes = {
  model: {
    size: [0.45, 1.7, 0.3],
    attachPoints: { hand_l: { position: [-0.25, 0.9, 0.2], rotationDeg: [0, 0, 0] }, hand_r: { position: [0.25, 0.9, 0.2], rotationDeg: [0, 0, 0] } },
  },
  bottle: { size: [0.06, 0.18, 0.06], attachPoints: { cap: { position: [0, 0.18, 0], rotationDeg: [0, 0, 0] } } },
  turntable: { size: [0.4, 0.05, 0.4], attachPoints: { top: { position: [0.1, 0.05, 0], rotationDeg: [0, 0, 0] } } },
}

function build(scene: SceneData, ops: Operation[]): SceneData {
  return ops.reduce(applyOperation, scene)
}

function worldPosition(o: THREE.Object3D): number[] {
  return o
    .getWorldPosition(new THREE.Vector3())
    .toArray()
    .map((v) => Math.round(v * 1000) / 1000 || 0)
}

// The world position of an attach point, read from the entity's shape.
const pointOf = (g: ReturnType<typeof buildSceneGraph>, id: string, point: string): THREE.Vector3 =>
  g.nodes[id]!.localToWorld(new THREE.Vector3(...g.shapes[id]!.attachPoints[point]!.position))

describe('white-model scene graph', () => {
  it('makes one node per entity, a pillar and cone for people and a box for props', () => {
    const g = buildSceneGraph(readingScene(), readingShapes)
    expect(Object.keys(g.nodes).sort()).toEqual(['chair', 'letter', 'lin'])
    expect(g.nodes.lin?.getObjectByName('pillar')).toBeDefined()
    expect(g.nodes.lin?.getObjectByName('cone')).toBeDefined()
    expect(g.nodes.chair?.getObjectByName('box')).toBeDefined()
    const box = new THREE.Box3().setFromObject(g.nodes.lin!)
    expect(box.max.y - box.min.y).toBeCloseTo(1.65, 2)
  })

  it('gives every entity of the reading scene its own colour', () => {
    const sample = prototypeScene()
    const g = buildSceneGraph(sample.scene, sample.shapes)
    const colours = Object.values(g.nodes).map((n) => {
      let hex = -1
      n.traverse((o) => {
        if (o instanceof THREE.Mesh && hex === -1) hex = (o.material as THREE.MeshStandardMaterial).color.getHex()
      })
      return hex
    })
    expect(colours).toHaveLength(8)
    expect(new Set(colours).size).toBe(colours.length)
  })

  it('shows in the white model where the back of a chair is, and what stands behind glass', () => {
    const sample = readingSample()
    const g = buildSceneGraph(sample.scene, { ...sample.shapes, door: { ...sample.shapes.door!, glass: true } })
    const chair = new THREE.Box3().setFromObject(g.nodes.chair!)
    expect(chair.max.y).toBeGreaterThan(0.8)
    const materials = (id: string): THREE.MeshStandardMaterial[] => {
      const found: THREE.MeshStandardMaterial[] = []
      g.nodes[id]!.traverse((o) => void (o instanceof THREE.Mesh && found.push(o.material as THREE.MeshStandardMaterial)))
      return found
    }
    expect(new Set(materials('chair')).size).toBe(1)
    expect(materials('door').some((m) => m.transparent)).toBe(true)
    expect(new Set([...materials('chair'), ...materials('door')].map((m) => m.color.getHex())).size).toBe(2)
  })

  it('keeps colours far apart past the fixed palette', () => {
    const colours = entityColors(30)
    const rgb = (c: number): number[] => [c >> 16, (c >> 8) & 0xff, c & 0xff]
    let closest = Infinity
    for (let i = 0; i < colours.length; i++) {
      for (let j = i + 1; j < colours.length; j++) {
        const [a, b] = [rgb(colours[i]!), rgb(colours[j]!)]
        closest = Math.min(closest, Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!))
      }
    }
    expect(colours).toHaveLength(30)
    expect(closest).toBeGreaterThanOrEqual(60)
  })

  it('places each entity at its evaluated position and facing', () => {
    const scene = build(readingScene(), [
      {
        op: 'move',
        entityId: 'lin',
        keys: [
          { frame: 0, position: [0, 0, 0], yawDeg: 0 },
          { frame: 24, position: [1, 0, 0.4], yawDeg: 90 },
        ],
      },
    ])
    const g = buildSceneGraph(scene, readingShapes)
    applyFrame(g, evaluateFrame(scene, 24))
    expect(worldPosition(g.nodes.lin!)).toEqual([1, 0, 0.4])
    expect(g.nodes.lin!.rotation.y).toBeCloseTo(Math.PI / 2, 6)
  })

  it('moves an attached prop with the attach point of its holder', () => {
    const scene = build(readingScene(), [
      { op: 'move', entityId: 'lin', keys: [{ frame: 0, position: [1, 0, 0], yawDeg: 90 }] },
      { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 60 },
    ])
    const g = buildSceneGraph(scene, readingShapes)
    applyFrame(g, evaluateFrame(scene, 60))
    // hand_r is at (0.25, 0.9, 0.2) in lin's frame; turning 90 degrees about Y maps it to (0.2, 0.9, -0.25).
    expect(worldPosition(g.nodes.letter!)).toEqual([1.2, 0.9, -0.25])
    applyFrame(g, evaluateFrame(scene, 59))
    expect(worldPosition(g.nodes.letter!)).toEqual([1, 0.75, 0.2])
  })

  it('turns an attached prop with the facing of the attach point', () => {
    const shapes: Shapes = {
      ...readingShapes,
      lin: { ...readingShapes.lin!, attachPoints: { hand_r: { position: [0.25, 0.9, 0.2], rotationDeg: [-90, 0, 0] } } },
    }
    const scene = build(readingScene(), [
      { op: 'move', entityId: 'lin', keys: [{ frame: 0, position: [1, 0, 0], yawDeg: 90 }] },
      { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 60 },
    ])
    const g = buildSceneGraph(scene, shapes)
    applyFrame(g, evaluateFrame(scene, 60))
    // The point turns the letter's top (+Y) to lin's back (-Z); lin faces +X, so the top faces -X.
    const top = new THREE.Vector3(0, 1, 0).applyQuaternion(g.nodes.letter!.getWorldQuaternion(new THREE.Quaternion()))
    expect(top.toArray().map((v) => Math.round(v * 1000) / 1000 || 0)).toEqual([-1, 0, 0])
  })

  it('follows a chain of attachments whatever order the entities are listed in', () => {
    const scene = build(cosmeticsScene(), [
      {
        op: 'move',
        entityId: 'turntable',
        keys: [
          { frame: 0, position: [0, 0.85, 0], yawDeg: 0 },
          { frame: 72, position: [0, 0.85, 0], yawDeg: 180 },
        ],
      },
    ])
    const g = buildSceneGraph(scene, cosmeticsShapes)
    applyFrame(g, evaluateFrame(scene, 72))
    expect(worldPosition(g.nodes.bottle!)).toEqual([-0.1, 0.9, 0])
  })

  it('shows only the mesh of the current prop state', () => {
    const scene = build(readingScene(), [{ op: 'change_state', entityId: 'letter', state: 'open', startFrame: 120, endFrame: 120 }])
    const g = buildSceneGraph(scene, readingShapes)
    applyFrame(g, evaluateFrame(scene, 119))
    expect(g.nodes.letter!.getObjectByName('state:folded')!.visible).toBe(true)
    expect(g.nodes.letter!.getObjectByName('state:open')!.visible).toBe(false)
    applyFrame(g, evaluateFrame(scene, 120))
    expect(g.nodes.letter!.getObjectByName('state:folded')!.visible).toBe(false)
    expect(g.nodes.letter!.getObjectByName('state:open')!.visible).toBe(true)
  })

  it('ends up with the same world transforms whatever order frames are applied in', () => {
    const scene = build(readingScene(), [
      {
        op: 'move',
        entityId: 'lin',
        keys: [
          { frame: 0, position: [0, 0, 0], yawDeg: 0 },
          { frame: 100, position: [1, 0, 0.4], yawDeg: 90 },
        ],
      },
      { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 60 },
    ])
    const snapshot = (g: ReturnType<typeof buildSceneGraph>): number[][] => Object.values(g.nodes).map((n) => n.matrixWorld.toArray())
    const fresh = buildSceneGraph(scene, readingShapes)
    applyFrame(fresh, evaluateFrame(scene, 80))
    const expected = snapshot(fresh)
    const scrubbed = buildSceneGraph(scene, readingShapes)
    for (const t of [200, 3, 61, 59, 150, 80]) applyFrame(scrubbed, evaluateFrame(scene, t))
    expect(snapshot(scrubbed)).toEqual(expected)
  })
})

describe('shapes that change', () => {
  const size = (o: THREE.Object3D): number[] => {
    const box = new THREE.Box3()
    o.traverseVisible((m) => m instanceof THREE.Mesh && box.expandByObject(m))
    return box
      .getSize(new THREE.Vector3())
      .toArray()
      .map((v) => Math.round(v * 1000) / 1000)
  }

  it('draws each prop state at its own size', () => {
    const shapes: Shapes = { ...readingShapes, letter: { ...readingShapes.letter!, stateSizes: { folded: [0.105, 0.01, 0.15], open: [0.21, 0.002, 0.15] } } }
    const scene = build(readingScene(), [{ op: 'change_state', entityId: 'letter', state: 'open', startFrame: 120, endFrame: 120 }])
    const g = buildSceneGraph(scene, shapes)
    applyFrame(g, evaluateFrame(scene, 119))
    expect(size(g.nodes.letter!)).toEqual([0.105, 0.01, 0.15])
    applyFrame(g, evaluateFrame(scene, 120))
    expect(size(g.nodes.letter!)).toEqual([0.21, 0.002, 0.15])
  })

  it('lowers a pillar to the height of the clip last started and keeps it there', () => {
    const shapes: Shapes = { ...readingShapes, lin: { ...readingShapes.lin!, clipHeights: { sit: 1.2, read: 1.2 } } }
    const scene = build(readingScene(), [
      { op: 'play_clip', entityId: 'lin', clip: 'walk', startFrame: 0, frames: 24 },
      { op: 'play_clip', entityId: 'lin', clip: 'sit', startFrame: 24, frames: 24 },
    ])
    const g = buildSceneGraph(scene, shapes)
    applyFrame(g, evaluateFrame(scene, 10))
    expect(size(g.nodes.lin!)[1]).toBeCloseTo(1.65, 2)
    applyFrame(g, evaluateFrame(scene, 100))
    const seated = new THREE.Box3()
    g.nodes.lin!.traverseVisible((m) => m instanceof THREE.Mesh && seated.expandByObject(m))
    expect(seated.max.y).toBeCloseTo(1.2, 2)
    expect(seated.min.y).toBeCloseTo(0, 2)
  })

  it('draws a character with a box body as a box that still takes clips', () => {
    const scene = readingScene()
    scene.entities.giant = { kind: 'character', clips: ['walk'], attachPoints: [], states: [] }
    const withClip = build(scene, [{ op: 'play_clip', entityId: 'giant', clip: 'walk', startFrame: 0, frames: 10 }])
    const g = buildSceneGraph(withClip, { ...readingShapes, giant: { size: [3, 6, 2], attachPoints: {}, body: 'box' } })
    expect(g.nodes.giant!.getObjectByName('pillar')).toBeUndefined()
    expect(g.nodes.giant!.getObjectByName('box')).toBeInstanceOf(THREE.Mesh)
  })
})

describe('white-model room', () => {
  it('stands every wall at its place facing into the room, with a doorway where the room has an opening', () => {
    const room: RoomBounds = {
      min: [-3, 0, -2],
      max: [3, 2.8, 3],
      openings: [
        { wall: 'minZ', from: -1, to: 0, height: 2 },
        { wall: 'maxX', from: 0, to: 1, height: 2 },
      ],
    }
    const g = buildSceneGraph(readingScene(), readingShapes, room)
    g.root.updateMatrixWorld(true)
    const walls = g.root.getObjectByName('room')!.children.filter((c) => c.name === 'wall')
    // Walls are drawn front side only, so a ray from inside meets a wall only where it faces into the room.
    const firstHit = (from: [number, number, number], dir: [number, number, number]): THREE.Vector3 | undefined =>
      new THREE.Raycaster(new THREE.Vector3(...from), new THREE.Vector3(...dir)).intersectObjects(walls)[0]?.point
    const toward: Record<Wall, { from: [number, number, number]; dir: [number, number, number] }> = {
      minX: { from: [0, 1, 0.5], dir: [-1, 0, 0] },
      maxX: { from: [0, 1, -1.5], dir: [1, 0, 0] },
      minZ: { from: [1.5, 1, 0.5], dir: [0, 0, -1] },
      maxZ: { from: [0, 1, 0.5], dir: [0, 0, 1] },
    }
    for (const wall of Object.keys(WALLS) as Wall[]) {
      const hit = firstHit(toward[wall].from, toward[wall].dir)
      expect(hit, wall).toBeDefined()
      expect(hit!.getComponent(WALLS[wall].axis), wall).toBeCloseTo(wallAt(room, wall), 6)
    }
    expect(firstHit([-0.5, 1, 0.5], [0, 0, -1])).toBeUndefined()
    expect(firstHit([-0.5, 2.4, 0.5], [0, 0, -1])).toBeDefined()
    expect(firstHit([0, 1, 0.5], [1, 0, 0])).toBeUndefined()
    expect(firstHit([0, 2.4, 0.5], [1, 0, 0])).toBeDefined()
  })

  it('closes the room with a ceiling at the room height that faces into the room', () => {
    const g = buildSceneGraph(readingScene(), readingShapes, { min: [-3, 0, -2], max: [3, 2.8, 3], openings: [] })
    g.root.updateMatrixWorld(true)
    const ceiling = g.root.getObjectByName('ceiling')!
    // The ceiling is drawn front side only, so a ray up from inside meets it only where it faces into the room.
    const hit = new THREE.Raycaster(new THREE.Vector3(0, 1, 0.5), new THREE.Vector3(0, 1, 0)).intersectObject(ceiling)[0]
    expect(hit?.point.y).toBeCloseTo(2.8, 6)
  })

  it('seats Lin on the chair in the reading sample: centred on the seat point, seated height above the seat', () => {
    const sample = readingSample()
    const g = buildSceneGraph(sample.scene, sample.shapes)
    const frame = sample.spans.linSit!.endFrame
    applyFrame(g, evaluateFrame(sample.scene, frame))
    g.root.updateMatrixWorld(true)
    const lin = worldPosition(g.nodes.lin!)
    const seatAt = pointOf(g, 'chair', 'seat')
      .toArray()
      .map((v) => Math.round(v * 1000) / 1000 || 0)
    expect([lin[0], lin[2]]).toEqual([seatAt[0], seatAt[2]])
    const visibleTop = (o: THREE.Object3D): number => {
      const box = new THREE.Box3()
      o.traverseVisible((m) => {
        if (m instanceof THREE.Mesh) box.expandByObject(m)
      })
      return box.max.y
    }
    // The chair's back stands above its seat.
    expect(visibleTop(g.nodes.chair!)).toBeGreaterThan(seatAt[1]! + 0.3)
    expect(visibleTop(g.nodes.lin!) - seatAt[1]!).toBeCloseTo(sample.shapes.lin!.clipHeights!.sit! - seatAt[1]!, 2)
    expect(visibleTop(g.nodes.lin!) - seatAt[1]!).toBeGreaterThan(0.6)
  })

  it("turns the letter in Lin's hand with her", () => {
    const sample = readingSample()
    const g = buildSceneGraph(sample.scene, sample.shapes)
    const turnOf = (frame: number): THREE.Quaternion => {
      applyFrame(g, evaluateFrame(sample.scene, frame))
      g.root.updateMatrixWorld(true)
      return g.nodes.letter!.getWorldQuaternion(new THREE.Quaternion())
    }
    // The letter's rotation over Lin's turn in her seat is a 15 degree turn about the vertical axis.
    const turn = sample.spans.linTurn!
    const before = turnOf(turn.startFrame)
    const relative = turnOf(turn.endFrame).multiply(before.invert())
    const angle = (2 * Math.acos(Math.min(1, Math.abs(relative.w))) * 180) / Math.PI
    const axis = new THREE.Vector3(relative.x, relative.y, relative.z).normalize()
    expect(angle).toBeCloseTo(15, 3)
    expect(Math.abs(axis.y)).toBeCloseTo(1, 3)
  })

  it('turns a node so that yaw 0 faces +Z and yaw 90 faces +X', () => {
    const sample = prototypeScene()
    const g = buildSceneGraph(sample.scene, sample.shapes)
    const facing = (yawDeg: number): THREE.Vector3 => {
      applyFrame(g, { ...evaluateFrame(sample.scene, 0), tao: { ...evaluateFrame(sample.scene, 0).tao!, yawDeg } })
      g.root.updateMatrixWorld(true)
      return new THREE.Vector3(0, 0, 1).applyQuaternion(g.nodes.tao!.getWorldQuaternion(new THREE.Quaternion()))
    }
    expect(facing(0).z).toBeCloseTo(1, 6)
    expect(facing(90).x).toBeCloseTo(1, 6)
  })

  it("puts every person's right hand on the right of the way they face", () => {
    const sample = prototypeScene()
    const g = buildSceneGraph(sample.scene, sample.shapes)
    applyFrame(g, evaluateFrame(sample.scene, 0))
    g.root.updateMatrixWorld(true)
    for (const id of ['lin', 'mei', 'tao']) {
      const node = g.nodes[id]!
      const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(node.getWorldQuaternion(new THREE.Quaternion()))
      const right = forward.clone().cross(new THREE.Vector3(0, 1, 0))
      const hand = pointOf(g, id, 'hand_r').sub(node.getWorldPosition(new THREE.Vector3()))
      expect(hand.dot(right), id).toBeGreaterThan(0.2)
    }
  })

  it("swings the reading scene's door into the room about a hinge that stays at the door frame", () => {
    const sample = readingSample()
    const g = buildSceneGraph(sample.scene, sample.shapes, sample.room!)
    const opening = sample.room!.openings.find((o) => o.wall === 'minZ')!
    const swing = sample.spans.doorSwing!
    for (let frame = swing.startFrame - 2; frame <= swing.endFrame + 2; frame++) {
      applyFrame(g, evaluateFrame(sample.scene, frame))
      g.root.updateMatrixWorld(true)
      const door = g.nodes.door!
      const hinge = pointOf(g, 'door', 'hinge')
      const freeEdge = door.localToWorld(new THREE.Vector3(0.45, 0, 0))
      expect(hinge.x, `hinge x at ${frame}`).toBeCloseTo(opening.from, 1)
      expect(Math.abs(hinge.z - sample.room!.min[2]), `hinge z at ${frame}`).toBeLessThan(0.03)
      expect(freeEdge.z, `free edge at ${frame}`).toBeGreaterThanOrEqual(sample.room!.min[2] - 1e-6)
    }
    applyFrame(g, evaluateFrame(sample.scene, swing.endFrame + 12))
    g.root.updateMatrixWorld(true)
    // Fully open, the door lies along the side of the doorway, inside the room.
    expect(g.nodes.door!.localToWorld(new THREE.Vector3(0.45, 0, 0)).z).toBeCloseTo(sample.room!.min[2] + 0.9, 2)
  })
})

describe('a change of state in the picture', () => {
  it('unfolds the letter bit by bit, lying on the same height throughout', () => {
    const shapes: Shapes = { ...readingShapes, letter: { ...readingShapes.letter!, stateSizes: { folded: [0.1, 0.01, 0.15], open: [0.2, 0.002, 0.15] } } }
    const scene = build(readingScene(), [
      { op: 'change_state', entityId: 'letter', state: 'open', startFrame: 100, endFrame: 120, actor: 'lin', hands: ['hand_l', 'hand_r'] },
    ])
    const g = buildSceneGraph(scene, shapes)
    const shown = (frame: number): THREE.Box3 => {
      applyFrame(g, evaluateFrame(scene, frame))
      const mesh = g.nodes.letter!.children.find((c) => c instanceof THREE.Mesh && c.visible)!
      return new THREE.Box3().setFromObject(mesh)
    }
    const width = (frame: number): number => shown(frame).getSize(new THREE.Vector3()).x
    expect(width(99)).toBeCloseTo(0.1, 5)
    expect(width(110)).toBeCloseTo(0.15, 5)
    expect(width(120)).toBeCloseTo(0.2, 5)
    // Going back to an earlier frame folds it again.
    expect(width(105)).toBeCloseTo(0.125, 5)
    expect(shown(110).min.y).toBeCloseTo(0.75, 5)
  })
})

describe('gravity that points up', () => {
  it('turns people and free props over, cone and all, and leaves what is fixed to the building', () => {
    const shapes: Shapes = { ...readingShapes, chair: { ...readingShapes.chair!, fixed: true } }
    const g = buildSceneGraph(readingScene(), shapes, undefined, -9.81)
    applyFrame(g, evaluateFrame(readingScene(), 0))
    const box = (id: string): THREE.Box3 => new THREE.Box3().setFromObject(g.nodes[id]!)
    expect(box('lin').max.y).toBeCloseTo(0, 5)
    expect(box('lin').min.y).toBeCloseTo(-1.65, 5)
    const cone = worldPosition(g.nodes.lin!.getObjectByName('cone')!)
    expect(cone[1]).toBeLessThan(0)
    expect(cone[2]).toBeGreaterThan(0)
    expect(box('chair').min.y).toBeCloseTo(0, 5)
  })
})

it('draws things that touch one behind the other, so that walls in one plane show no stripes', () => {
  const wall = (x: number): SceneData['startState']['transforms'][string] => ({ position: [x, 0, 0], yawDeg: 0 })
  const scene: SceneData = {
    ...readingScene(),
    entities: Object.fromEntries(['a', 'b', 'c', 'far'].map((id) => [id, { kind: 'prop' as const, states: [], clips: [], attachPoints: [] }])),
    startState: { transforms: { a: wall(0), b: wall(1.9), c: wall(3.8), far: wall(20) }, attachments: {}, propStates: {} },
    tracks: {},
  }
  const { nodes } = buildSceneGraph(
    scene,
    Object.fromEntries(Object.keys(scene.entities).map((id) => [id, { size: [2, 2.6, 0.12] as const, attachPoints: {} }])),
  )
  const behind = (id: string): number => {
    let units = NaN
    nodes[id]!.traverse((o) => void (o instanceof THREE.Mesh && (units = (o.material as THREE.Material).polygonOffsetUnits)))
    return units
  }
  expect(behind('b')).toBeGreaterThan(behind('a'))
  expect(behind('c')).not.toBe(behind('b'))
  expect(behind('far')).toBe(0)
})
