import * as THREE from 'three'
import { evaluateFrame } from '../../../shared/evaluate.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { buildThreeCamera, poseCamera } from './camera-view.js'
import { applyFrame, buildSceneGraph, type PeopleAs, type SceneGraph } from './scene-graph.js'

export interface World {
  scene: THREE.Scene
  graph: SceneGraph
  cameras: Record<string, THREE.PerspectiveCamera>
  // Puts everything, moving cameras included, where it is at a frame.
  show(frame: number): void
}

// Grey-box lighting; the 3D picture never changes with the interface theme.
const KEY_LIGHT = 0xffffff
const GROUND_BOUNCE = 0x3d3d3d
const AMBIENT = 0.5

// Preview and export both build their world here, so the two always show the same places, facings and timing.
// `grid`: the ground grid is an editing aid, shown or hidden by the user in the preview and never drawn into an export.
// `people`: figures in the preview, pillars in a video a video model is given.
export function buildWorld(bundle: SceneBundle, { grid = true, people = 'figure' }: { grid?: boolean; people?: PeopleAs } = {}): World {
  const scene = new THREE.Scene()
  const graph = buildSceneGraph(bundle.scene, bundle.shapes, bundle.room ?? undefined, bundle.world.gravity, bundle.models, people)
  graph.root.getObjectByName('ground-grid')!.visible = grid
  const sun = new THREE.DirectionalLight(KEY_LIGHT, 2)
  sun.position.set(3, 6, 4)
  // The hemisphere light gives the downward-facing ceiling only its dark ground bounce; the ambient light lifts it so
  // the ceiling reads as a surface.
  scene.add(graph.root, sun, new THREE.HemisphereLight(KEY_LIGHT, GROUND_BOUNCE, 1.2), new THREE.AmbientLight(KEY_LIGHT, AMBIENT))
  const aspect = bundle.width / bundle.height
  const cameras = Object.fromEntries(bundle.cameras.map((c) => [c.id, buildThreeCamera(c, aspect)]))
  const moving = bundle.cameras.filter((c) => c.moves)
  const show = (frame: number): void => {
    applyFrame(graph, evaluateFrame(bundle.scene, frame))
    for (const c of moving) poseCamera(cameras[c.id]!, c, frame)
  }
  return { scene, graph, cameras, show }
}
