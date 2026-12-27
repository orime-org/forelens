import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { evaluateFrame } from '../../../../shared/evaluate.js'
import { readingSample } from '../../../../shared/samples/reading.js'
import { buildThreeCamera } from '../camera-view.js'
import { declutter, LABEL_BOX_HEIGHT, labelPositions, type Label } from '../labels.js'
import { applyFrame, buildSceneGraph } from '../scene-graph.js'

const s = readingSample()
const rect = { x: 0, y: 0, width: 1600, height: 900 }

function setup(frame: number, cameraId: string): ReturnType<typeof labelPositions> {
  const g = buildSceneGraph(s.scene, s.shapes)
  applyFrame(g, evaluateFrame(s.scene, frame))
  const camera = buildThreeCamera(
    s.cameras.find((c) => c.id === cameraId)!,
    16 / 9,
  )
  return labelPositions(g, s.names, camera, rect)
}

describe('labelPositions', () => {
  it('puts each name just above its object inside the view', () => {
    const lin = setup(0, 'cam-a').find((l) => l.id === 'lin')!
    expect(lin.name).toBe('Lin')
    expect(lin.visible).toBe(true)
    const head = new THREE.Vector3(...s.scene.startState.transforms.lin!.position).setY(1.65)
    const camera = buildThreeCamera(
      s.cameras.find((c) => c.id === 'cam-a')!,
      16 / 9,
    )
    const ndc = head.project(camera)
    expect(lin.y).toBeLessThan(((1 - ndc.y) / 2) * rect.height)
    expect(lin.x).toBeGreaterThan(0)
    expect(lin.x).toBeLessThan(rect.width)
  })

  it('hides a name whose object is behind the camera', () => {
    // cam-b looks from the table side toward Lin; the start position of Lin at the far side stays in front,
    // so use a camera turned away from the scene.
    const g = buildSceneGraph(s.scene, s.shapes)
    applyFrame(g, evaluateFrame(s.scene, 0))
    const away = buildThreeCamera({ id: 'away', position: [0, 1.5, -1], target: [0, 1.5, -5], focalLength: 35, sensor: 'super35' }, 16 / 9)
    expect(labelPositions(g, s.names, away, rect).every((l) => !l.visible)).toBe(true)
  })

  it('keeps the name at the edge of a close shot that leaves the head out', () => {
    const g = buildSceneGraph(s.scene, s.shapes)
    applyFrame(g, evaluateFrame(s.scene, 0))
    const [x, , z] = s.scene.startState.transforms.lin!.position
    const hands = buildThreeCamera({ id: 'hands', position: [x + 1, 1, z], target: [x, 1, z], focalLength: 50, sensor: 'super35' }, 16 / 9)
    const lin = labelPositions(g, s.names, hands, rect).find((l) => l.id === 'lin')!
    expect(lin).toMatchObject({ visible: true, y: 0 })
    expect(lin.x).toBeGreaterThan(0)
    expect(lin.x).toBeLessThan(rect.width)
  })

  it('drops the name of a seated person with the top of the pillar', () => {
    const standing = setup(10, 'cam-a').find((l) => l.id === 'lin')!
    const seated = setup(155, 'cam-a').find((l) => l.id === 'lin')!
    expect(seated.visible && standing.visible).toBe(true)
    const camera = buildThreeCamera(
      s.cameras.find((c) => c.id === 'cam-a')!,
      16 / 9,
    )
    const g = buildSceneGraph(s.scene, s.shapes)
    applyFrame(g, evaluateFrame(s.scene, 155))
    const top = new THREE.Vector3(...evaluateFrame(s.scene, 155).lin!.position).setY(1.2 + 0.15).project(camera)
    expect(seated.y).toBeCloseTo(((1 - top.y) / 2) * rect.height, 0)
  })

  it('follows a held prop', () => {
    const taken = s.spans.linTake!.startFrame
    const before = setup(taken - 10, 'cam-a').find((l) => l.id === 'letter')!
    const held = setup(taken + 12, 'cam-a').find((l) => l.id === 'letter')!
    expect([held.x, held.y]).not.toEqual([before.x, before.y])
  })
})

describe('declutter', () => {
  it('lifts a farther label above a nearer one it would overlap', () => {
    const out = declutter([
      { id: 'table', name: 'Table', x: 500, y: 300, visible: true, depth: 4 },
      { id: 'letter', name: 'Letter', x: 505, y: 302, visible: true, depth: 4.2 },
      { id: 'chair', name: 'Chair', x: 800, y: 300, visible: true, depth: 3 },
    ])
    const table = out.find((l) => l.id === 'table')!
    const letter = out.find((l) => l.id === 'letter')!
    expect(table.y).toBe(300)
    expect(letter.y).toBeLessThanOrEqual(table.y - LABEL_BOX_HEIGHT)
    expect(out.find((l) => l.id === 'chair')!.y).toBe(300)
  })

  it('leaves hidden labels out of the check', () => {
    const out = declutter([
      { id: 'a', name: 'A', x: 100, y: 100, visible: false, depth: 1 },
      { id: 'b', name: 'B', x: 100, y: 100, visible: true, depth: 2 },
    ])
    expect(out.find((l) => l.id === 'b')!.y).toBe(100)
  })

  it('finishes when a name lands a hair inside the box of the one it was lifted above', () => {
    // Positions met in a short window: Letter sits 20 px above Chair, but floating point puts it a hair closer.
    const at = (id: string, x: number, y: number, depth: number): Label => ({ id, name: id, x, y, visible: true, depth })
    const out = declutter([
      at('Lin', 245.15189813224868, 0.5310249467880603, 1),
      at('Chair', 248.2526463631871, -19.46897505321194, 2),
      at('Letter', 247.65203869580853, -39.468975053211935, 3),
    ])
    expect(out.find((l) => l.id === 'Letter')!.y).toBeLessThanOrEqual(-39.46)
  })

  it('moves a name out of a box kept clear for the picture caption, to just below it', () => {
    const caption = { x: 8, y: 6, width: 180, height: 18 }
    const [lin] = declutter([{ id: 'lin', name: 'Lin', x: 60, y: 20, visible: true, depth: 2 }], { keepOut: [caption] })
    expect(lin!.y).toBe(caption.y + caption.height + LABEL_BOX_HEIGHT)
    expect(lin!.x).toBe(60)
  })

  it('leaves a name beside a kept-clear box where it is', () => {
    const [chair] = declutter([{ id: 'chair', name: 'Chair', x: 400, y: 20, visible: true, depth: 2 }], { keepOut: [{ x: 8, y: 6, width: 180, height: 18 }] })
    expect(chair!.y).toBe(20)
  })

  it('keeps a whole name inside the top of the picture', () => {
    const [tao] = declutter([{ id: 'tao', name: 'Tao', x: 300, y: 50, visible: true, depth: 2 }], { picture: { x: 0, y: 40, width: 800, height: 450 } })
    expect(tao!.y).toBe(40 + LABEL_BOX_HEIGHT)
  })
})
