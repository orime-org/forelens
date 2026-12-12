import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { evaluateFrame } from '../../../../shared/evaluate.js'
import { readingSample } from '../../../../shared/samples/reading.js'
import { buildThreeCamera } from '../camera-view.js'
import { labelPositions } from '../labels.js'
import { applyFrame, buildSceneGraph } from '../scene-graph.js'

const s = readingSample()
const rect = { x: 0, y: 0, width: 1600, height: 900 }

function setup(frame: number, cameraId: string): ReturnType<typeof labelPositions> {
  const g = buildSceneGraph(s.scene, s.shapes)
  applyFrame(g, evaluateFrame(s.scene, frame))
  const camera = buildThreeCamera(s.cameras.find((c) => c.id === cameraId)!, 16 / 9)
  return labelPositions(g, s.names, s.shapes, camera, rect)
}

describe('labelPositions', () => {
  it('puts each name just above its object inside the view', () => {
    const lin = setup(0, 'cam-a').find((l) => l.id === 'lin')!
    expect(lin.name).toBe('Lin')
    expect(lin.visible).toBe(true)
    const head = new THREE.Vector3(...s.scene.startState.transforms.lin!.position).setY(1.65)
    const camera = buildThreeCamera(s.cameras.find((c) => c.id === 'cam-a')!, 16 / 9)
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
    expect(labelPositions(g, s.names, s.shapes, away, rect).every((l) => !l.visible)).toBe(true)
  })

  it('follows a held prop', () => {
    const before = setup(60, 'cam-a').find((l) => l.id === 'letter')!
    const held = setup(100, 'cam-a').find((l) => l.id === 'letter')!
    expect([held.x, held.y]).not.toEqual([before.x, before.y])
  })
})
