import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { expect, it, vi } from 'vitest'
import { evaluateFrame, POSTURE_FRAMES } from '../../../../shared/evaluate.js'
import { applyOperation, type IntentOperation, type SceneIntent } from '../../../../shared/operations.js'
import { readingSample } from '../../../../shared/samples/reading.js'
import { resolveScene } from '../../../../shared/timing.js'
import { addPeople } from '../people.js'
import { applyFrame, buildSceneGraph } from '../scene-graph.js'

it('keeps the feet on the floor and in their place while a body sits down and gets up', async () => {
  const bytes = readFileSync(new URL('../assets/person.glb', import.meta.url))
  vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader) {
    return this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '')
  })
  const sample = readingSample()
  const on = { entityId: 'chair', point: 'seat' }
  const { lin, chair } = sample.scene.entities
  const base: SceneIntent = {
    id: 's',
    lengthFrames: 0,
    entities: { lin: lin!, chair: chair! },
    startState: { transforms: { lin: { position: [0, 0, 1.2], yawDeg: 180 }, chair: { position: [0, 0, 0], yawDeg: 0 } }, propStates: {}, attachments: {} },
    tracks: {},
  }
  const written: IntentOperation[] = [
    { op: 'play_clip', id: 'sit', entityId: 'lin', clip: 'sit', on, startFrame: 1 },
    { op: 'play_clip', id: 'rise', entityId: 'lin', clip: 'stand', on, after: { id: 'sit', delayFrames: 12 } },
  ]
  const { scene } = resolveScene(
    written.reduce((s: SceneIntent, o) => applyOperation(s, o), base),
    sample.shapes,
    24,
  )
  const graph = buildSceneGraph(scene, sample.shapes)
  const people = addPeople({ ...sample, scene, sounds: [] }, graph)
  await people.ready
  const [sit, rise] = scene.tracks['lin']!.flatMap((o) => (o.op === 'play_clip' && o.clip !== 'walk' ? [o] : []))
  const feet = (frame: number): THREE.Vector3[] => {
    const at = evaluateFrame(scene, frame)
    applyFrame(graph, at)
    people.show(frame, at)
    graph.nodes['lin']!.updateWorldMatrix(true, true)
    return ['foot_l', 'ball_l', 'foot_r', 'ball_r'].map((b) => graph.nodes['lin']!.getObjectByName(b)!.getWorldPosition(new THREE.Vector3()))
  }
  // On the way there it takes steps.
  expect(Math.max(...Array.from({ length: sit!.startFrame }, (_, f) => feet(f)).map(([l, , r]) => Math.abs(l!.z - r!.z)))).toBeGreaterThan(0.45)
  const rest = feet(rise!.startFrame)
  for (const [clip, landed] of [
    [sit!, (k: number): boolean => k > 0.6],
    [rise!, (k: number): boolean => k < 0.4],
  ] as const) {
    for (let k = 0; k <= POSTURE_FRAMES; k++) {
      const now = feet(Math.min(clip.startFrame + k, scene.lengthFrames - 1))
      for (const [i, p] of now.entries()) {
        // An ankle is about 9 cm over the sole.
        expect(p.y, `frame ${k} from ${clip.startFrame}, joint ${i}`).toBeGreaterThan(i % 2 ? -0.02 : 0.06)
        expect(p.y).toBeLessThan(0.2)
        if (landed(k / POSTURE_FRAMES)) expect(p.distanceTo(rest[i]!)).toBeLessThan(0.02)
      }
    }
  }
})
