import * as THREE from 'three'
import { roomBounds } from '../../../shared/room.js'
import type { SceneBundle, SceneLight } from '../../../shared/scene-file.js'

// Even, shadowless light: the white-model video says where things are and never how the scene is lit.
export function evenLight(): THREE.Object3D[] {
  const sun = new THREE.DirectionalLight(0xffffff, 2)
  sun.position.set(3, 6, 4)
  // The hemisphere light gives the downward-facing ceiling only its dark ground bounce; the ambient light lifts it so
  // the ceiling reads as a surface.
  return [sun, new THREE.HemisphereLight(0xffffff, 0x3d3d3d, 1.2), new THREE.AmbientLight(0xffffff, 0.5)]
}

// Light strengths a written brightness of 1 stands for, tuned by eye against a furnished room.
const ORDINARY = { ambient: 1.9, sun: 2.8, lamp: 14, spot: 60 }
const GROUND = 0x8a7a66
// Each light with shadows takes one of the few textures a graphics card gives a material.
const SHADOWS = 4

// How bright a light is at a frame, beside what it is written with.
export const shineAt = ({ brightness, changes = [] }: SceneLight, frame: number): number =>
  changes.filter((c) => c.frame <= frame).reduce((last, c) => (c.frame >= last.frame ? c : last), { frame: -1, brightness }).brightness

// The preview's light: what the scene is set to, or soft daylight. Without a light of its own the scene's own walls
// and roof throw no shadow, so a set with a ceiling is not left in the dark.
// `show` sets every light as it shines at a frame.
export function previewLight(bundle: SceneBundle): { lights: THREE.Object3D[]; show(frame: number): void } {
  const { min, max } = bundle.room ?? roomBounds(bundle.scene)
  const middle = new THREE.Vector3()
    .addVectors(new THREE.Vector3(...min), new THREE.Vector3(...max))
    .multiplyScalar(0.5)
    .setY(min[1])
  const span = Math.hypot(max[0] - min[0], max[2] - min[2], max[1] - min[1])
  const daylight: SceneLight[] = [
    { id: 'day', kind: 'ambient', color: '#f4f7ff', brightness: 1 },
    {
      id: 'key',
      kind: 'sun',
      color: '#fff0da',
      brightness: 1,
      position: [middle.x + span * 0.35, middle.y + span * 0.8, middle.z + span * 0.35],
      target: middle.toArray(),
    },
  ]
  let shadows = 0
  const set: ((frame: number) => void)[] = []
  const lights = (bundle.lights.length > 0 ? bundle.lights : daylight).flatMap((l): THREE.Object3D[] => {
    const power = ORDINARY[l.kind] * l.brightness
    const changing = <T extends THREE.Light>(light: T): T => {
      if (l.changes) set.push((frame) => (light.intensity = ORDINARY[l.kind] * shineAt(l, frame)))
      return light
    }
    if (l.kind === 'ambient') return [changing(new THREE.HemisphereLight(l.color, new THREE.Color(l.color).multiply(new THREE.Color(GROUND)), power))]
    const light = changing(
      l.kind === 'sun'
        ? new THREE.DirectionalLight(l.color, power)
        : l.kind === 'lamp'
          ? new THREE.PointLight(l.color, power)
          : new THREE.SpotLight(l.color, power, 0, Math.PI / 6, 0.5),
    )
    light.position.set(...l.position!)
    if (shadows++ < SHADOWS) {
      light.castShadow = true
      light.shadow.mapSize.setScalar(l.kind === 'sun' ? 2048 : 1024)
      light.shadow.radius = 4
      light.shadow.normalBias = 0.02
      light.shadow.bias = -0.0005
    }
    if (light instanceof THREE.PointLight) return [light]
    light.target.position.set(...l.target!)
    if (light instanceof THREE.DirectionalLight) {
      // A sun is only a direction: it is moved back until the whole scene is in front of it.
      const from = light.position
        .clone()
        .sub(light.target.position)
        .setLength(span * 1.5)
      light.target.position.copy(middle)
      light.position.copy(middle).add(from)
      Object.assign(light.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 0.1, far: span * 3 })
    }
    return [light, light.target]
  })
  return { lights, show: (frame) => set.forEach((s) => s(frame)) }
}

// What lies around a scene: in the open, ground that takes shadows, running into haze at the edge.
export function surroundings(bundle: SceneBundle): { ground: THREE.Mesh | null; haze: THREE.Color } {
  const ambient = bundle.lights.find((l) => l.kind === 'ambient')
  // Seen through a doorway, what is outside a room is a dim hall.
  const far = bundle.room ? 0x4a4642 : 0xaab4bf
  const haze = new THREE.Color(far)
  if (bundle.lights.length > 0) haze.multiply(new THREE.Color(ambient?.color ?? '#000000')).multiplyScalar(Math.min(1.2, ambient?.brightness ?? 0))
  if (bundle.room) return { ground: null, haze }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x8f8a80, roughness: 0.95 }))
  ground.name = 'ground'
  ground.receiveShadow = true
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.03
  return { ground, haze }
}
