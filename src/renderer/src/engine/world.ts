import * as THREE from 'three'
import { evaluateFrame } from '../../../shared/evaluate.js'
import type { SceneData } from '../../../shared/operations.js'
import { poses } from '../../../shared/pose.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { buildThreeCamera, poseCamera } from './camera-view.js'
import { drawMarks } from './ground-marks.js'
import { evenLight, surroundings, previewLight } from './lighting.js'
import { addPeople } from './people.js'
import { applyFrame, buildSceneGraph, type DrawnAs, type SceneGraph } from './scene-graph.js'

export interface World {
  scene: THREE.Scene
  graph: SceneGraph
  cameras: Record<string, THREE.PerspectiveCamera>
  // Settles when the model files and the people have been read; until then models are missing and people are pillars.
  ready: Promise<void>
  // Puts everything, moving cameras included, where it is at a frame.
  show(frame: number): void
  // Gives back what the graphics card holds for this world.
  dispose(): void
}

// Frames a thing takes in the preview from where it was into the hand that takes it, or out of it. In the scene, and in
// the white model, it changes places on one frame.
const HANDOVER = 8
interface Handover {
  id: string
  frame: number
}

function handoversOf(scene: SceneData): Handover[] {
  return Object.entries(scene.tracks).flatMap(([id, track]) =>
    track
      .flatMap((o) => (o.op === 'attach' ? [o.startFrame, ...(o.endFrame === undefined ? [] : [o.endFrame])] : []))
      .flatMap((frame) => (frame > 0 && frame < scene.lengthFrames ? [{ id, frame }] : [])),
  )
}

function ease(bundle: SceneBundle, graph: SceneGraph, { id, frame }: Handover, now: number): void {
  const before = poses(evaluateFrame(bundle.scene, frame - 1), bundle.shapes, bundle.world.gravity)[id]
  const node = graph.nodes[id]
  if (!before || !node) return
  const left = 1 - THREE.MathUtils.smoothstep(now, frame - 1, frame - 1 + HANDOVER)
  node.position.lerp(before.position, left)
  node.quaternion.slerp(before.quaternion, left)
  node.updateMatrixWorld(true)
}

// Preview and export both build their world here, so the two always show the same places, facings and timing.
// `grid`: the ground grid is an editing aid, shown or hidden by the user in the preview and never drawn into an export.
// `as`: the preview the user judges the film by, or the white model a video model is given.
export function buildWorld(bundle: SceneBundle, { grid = true, as = 'preview' }: { grid?: boolean; as?: DrawnAs } = {}): World {
  const scene = new THREE.Scene()
  const graph = buildSceneGraph(bundle.scene, bundle.shapes, bundle.room ?? undefined, bundle.world.gravity, bundle.models, as, bundle.lights.length > 0)
  graph.root.getObjectByName('ground-grid')!.visible = grid
  const light = as === 'preview' ? previewLight(bundle) : { lights: evenLight(), show: () => {} }
  scene.add(graph.root, ...light.lights)
  if (as === 'preview') {
    const { ground, haze } = surroundings(bundle)
    scene.background = haze
    if (ground) {
      scene.add(ground)
      scene.fog = new THREE.Fog(haze, 20, 120)
    }
  }
  const marks = drawMarks(bundle, as)
  if (marks) scene.add(marks.mesh)
  const handovers = as === 'preview' ? handoversOf(bundle.scene) : []
  const people = as === 'preview' ? addPeople(bundle, graph) : null
  const aspect = bundle.width / bundle.height
  const cameras = Object.fromEntries(bundle.cameras.map((c) => [c.id, buildThreeCamera(c, aspect)]))
  const moving = bundle.cameras.filter((c) => c.moves || c.handheld)
  const show = (frame: number): void => {
    const at = evaluateFrame(bundle.scene, frame)
    applyFrame(graph, at)
    for (const h of handovers) if (frame >= h.frame && frame < h.frame + HANDOVER) ease(bundle, graph, h, frame)
    people?.show(frame, at)
    light.show(frame)
    marks?.show(frame)
    for (const c of moving) poseCamera(cameras[c.id]!, c, frame, bundle.fps)
  }
  const dispose = (): void =>
    scene.traverse((o) => {
      if (o instanceof THREE.DirectionalLight || o instanceof THREE.PointLight || o instanceof THREE.SpotLight) o.shadow.dispose()
      else if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose()
      else if (o instanceof THREE.Mesh) o.geometry.dispose()
    })
  return { scene, graph, cameras, ready: Promise.all([graph.ready, people?.ready]).then(() => undefined), show, dispose }
}
