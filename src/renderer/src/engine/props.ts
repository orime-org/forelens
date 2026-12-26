import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Look } from '../../../shared/look.js'
import type { Vec3 } from '../../../shared/operations.js'
import type { Shape } from '../../../shared/prefab.js'

const surface = (color: number, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, ...more })

// Ordinary things in the preview, built from their real size so any table or sofa of a project gets its own
// proportions; the white model shows the same forms in one colour each. Everything stands on y = 0 and faces +Z. `own` is the entity's colour.
export function propMeshes(look: Look | undefined, shape: Shape, own: THREE.Material): THREE.Object3D[] {
  const [w, h, d] = shape.size
  const parts: THREE.Object3D[] = []
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, at: Vec3, turn: Vec3 = [0, 0, 0]): void => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(...at)
    mesh.rotation.set(...turn)
    parts.push(mesh)
  }
  // A block by its size and the middle of its underside, its edges softened by up to `round` metres.
  const block = (size: Vec3, [x, y, z]: Vec3, material: THREE.Material, round = 0.01): void => {
    const [sx, sy, sz] = size.map((v) => Math.max(v, 0.001)) as Vec3
    add(new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(round, Math.min(sx, sy, sz) * 0.45)), material, [x, y + sy / 2, z])
  }
  const rod = (radius: number, length: number, [x, y, z]: Vec3, material: THREE.Material, top = radius): void =>
    add(new THREE.CylinderGeometry(top, radius, length, 24), material, [x, y + length / 2, z])
  const legs = (height: number, thick: number, material: THREE.Material): void => {
    for (const x of [-1, 1]) for (const z of [-1, 1]) block([thick, height, thick], [x * (w / 2 - thick), 0, z * (d / 2 - thick)], material)
  }
  const wood = (color = 0x8a6242): THREE.Material => surface(color, 0.6)
  const seatY = shape.attachPoints['seat']?.position[1] ?? Math.min(h, 0.45)

  // A door has a handle on each side: at its point `handle`, else opposite the hinge, which is on the -X side.
  const small = Math.min(1, w / 0.6)
  const handle = shape.attachPoints['handle']?.position
  const grip = [handle?.[0] ?? w / 2 - 0.05 * small, handle?.[1] ?? Math.min(1, h * 0.48)] as const
  const metal = surface(0xb9b2a4, 0.3, { metalness: 0.8 })

  // A glass door is drawn as a pane in its frame, with an upright bar to hold.
  switch (shape.glass ? 'window' : look) {
    case 'table':
    case 'desk': {
      const top = Math.min(0.04, h * 0.2)
      block([w, top, d], [0, h - top, 0], wood())
      legs(h - top, Math.min(0.06, w * 0.12, d * 0.12), wood(0x6f4d33))
      if (look === 'desk') block([w * 0.28, h * 0.5, d * 0.8], [w * 0.32, h * 0.45 - top, 0], wood(0x7a5539))
      break
    }
    case 'chair': {
      const thick = Math.min(0.04, w * 0.1)
      const back = Math.max(h, seatY + 0.42)
      block([w, 0.05, d], [0, seatY - 0.05, 0], own, 0.02)
      legs(seatY - 0.05, thick, wood(0x6f4d33))
      block([w * 0.94, (back - seatY) * 0.6, thick], [0, back - (back - seatY) * 0.6, -d / 2 + thick / 2], own, 0.02)
      for (const x of [-1, 1]) block([thick, back - seatY, thick], [x * (w / 2 - thick), seatY, -d / 2 + thick / 2], wood(0x6f4d33))
      break
    }
    case 'sofa': {
      const arm = Math.min(0.18, w * 0.12)
      const hasBack = h > seatY + 0.15
      const back = hasBack ? Math.min(0.22, d * 0.28) : 0
      block([w - 2 * arm, seatY - 0.14, d], [0, 0.08, 0], own, 0.03)
      const seats = Math.max(1, Math.round((w - 2 * arm) / 0.7))
      const each = (w - 2 * arm) / seats
      for (let i = 0; i < seats; i++) {
        const x = -w / 2 + arm + each * (i + 0.5)
        block([each - 0.01, 0.14, d - back], [x, seatY - 0.12, back / 2], own, 0.05)
        if (hasBack) block([each - 0.01, h - seatY, back], [x, seatY, -d / 2 + back / 2 + 0.03], own, 0.07)
      }
      if (hasBack) block([w, h - 0.08 - 0.06, 0.08], [0, 0.08, -d / 2 + 0.04], own, 0.03)
      for (const x of [-1, 1]) block([arm, Math.min(h, seatY + 0.17) - 0.05, d], [x * (w / 2 - arm / 2), 0.05, 0], own, 0.05)
      break
    }
    case 'bed': {
      block([w, h * 0.45, d], [0, h * 0.1, 0], wood())
      block([w * 0.96, h * 0.45, d * 0.96], [0, h * 0.55, 0], surface(0xe9e4da, 0.95), 0.08)
      block([w, h * 0.12, d * 0.62], [0, h * 0.92, d * 0.17], own, 0.05)
      const pillows = w > 1.2 ? [-0.24, 0.24] : [0]
      for (const x of pillows) block([Math.min(0.65, w * 0.42), 0.12, 0.38], [x * w, h * 0.97, -d * 0.36], surface(0xf4f1ea, 0.95), 0.06)
      block([w, h + 0.5, 0.06], [0, 0, -d / 2 - 0.03], wood(0x7a5539))
      break
    }
    case 'cabinet': {
      block([w, h, d], [0, 0, -0.01], wood())
      const doors = Math.max(1, Math.round(w / 0.5))
      for (let i = 0; i < doors; i++) {
        const x = -w / 2 + (w / doors) * (i + 0.5)
        block([w / doors - 0.015, h - 0.1, 0.02], [x, 0.07, d / 2 - 0.01], wood(0x9a7150))
        block([0.015, 0.12, 0.02], [x + (w / doors) * (i % 2 ? -0.38 : 0.38), h * 0.5, d / 2 + 0.01], surface(0x3a3a3a, 0.4, { metalness: 0.6 }))
      }
      break
    }
    case 'shelf': {
      for (const x of [-1, 1]) block([0.03, h, d], [x * (w / 2 - 0.015), 0, 0], wood())
      block([w, h, 0.015], [0, 0, -d / 2 + 0.01], wood(0x7a5539))
      const boards = Math.max(2, Math.round(h / 0.4))
      for (let i = 0; i <= boards; i++) block([w, 0.025, d], [0, (i * (h - 0.025)) / boards, 0], wood())
      // Books, their sizes and colours fixed by where they stand.
      const covers = [0x7a3b34, 0x35506b, 0xc9b48a, 0x4b5b43, 0x8a8478].map((c) => surface(c, 0.9))
      for (let i = 0; i < boards; i++) {
        const tall = (h / boards) * 0.72
        for (let k = 0, x = -w / 2 + 0.05; x < w * (0.1 + 0.32 * ((i * 7) % 3) * 0.5); k++) {
          const thick = 0.025 + 0.012 * ((i + k * 3) % 3)
          block(
            [thick, tall * (0.8 + 0.06 * ((i * 2 + k) % 4)), d * 0.65],
            [x + thick / 2, (i * (h - 0.025)) / boards + 0.025, 0],
            covers[(i * 3 + k * 2) % covers.length]!,
            0.003,
          )
          x += thick + 0.002
        }
      }
      break
    }
    case 'lamp':
    case 'floor-lamp': {
      const shade = Math.min(h * 0.45, 0.35)
      const r = Math.min(w, d) / 2
      const metal = surface(0x3f3b36, 0.4, { metalness: 0.5 })
      rod(r * 0.7, 0.02, [0, 0, 0], metal)
      rod(0.012, h - shade * 0.6, [0, 0, 0], metal)
      add(
        new THREE.CylinderGeometry(r * 0.65, r, shade, 32, 1, true),
        surface(0xf3e3c3, 0.9, { side: THREE.DoubleSide, emissive: 0xffd9a0, emissiveIntensity: 0.55 }),
        [0, h - shade / 2, 0],
      )
      break
    }
    case 'door': {
      block([w, h, d], [0, 0, 0], wood(0x8f6a4a), 0.004)
      for (const side of [-1, 1]) {
        for (const [y, tall] of [
          [0.12, 0.34],
          [0.54, 0.38],
        ] as const)
          block([w * 0.7, h * tall, 0.012], [0, h * y, side * (d / 2 + 0.002)], wood(0x7b593d), 0.006)
        block([0.12 * small, 0.02 * small, 0.02 * small], [grip[0] - 0.05 * small, grip[1], side * (d / 2 + 0.045 * small)], metal)
        block([0.02 * small, 0.02 * small, 0.05 * small], [grip[0], grip[1], side * (d / 2 + 0.02 * small)], metal)
      }
      break
    }
    case 'window': {
      const bar = Math.min(0.06, w * 0.08)
      const frame = surface(0xece8df, 0.6)
      add(new THREE.BoxGeometry(w - bar, h - bar, 0.006), surface(0xcfe3ee, 0.05, { transparent: true, opacity: 0.3 }), [0, h / 2, 0])
      for (const x of look === 'window' ? [-1, 0, 1] : [-1, 1]) block([bar, h, d], [x * (w / 2 - bar / 2), 0, 0], frame)
      for (const y of [0, h - bar]) block([w, bar, d], [0, y, 0], frame)
      if (look === 'door')
        for (const side of [-1, 1]) {
          block([0.025 * small, 0.3 * small, 0.025 * small], [grip[0], grip[1] - 0.15 * small, side * (d / 2 + 0.05 * small)], metal)
          for (const y of [-0.12, 0.1]) block([0.02 * small, 0.02 * small, 0.05 * small], [grip[0], grip[1] + y * small, side * (d / 2 + 0.025 * small)], metal)
        }
      break
    }
    case 'screen': {
      block([w, h, d * 0.6], [0, 0, -d * 0.2], surface(0x18181a, 0.5))
      block([w * 0.97, h * 0.94, d * 0.3], [0, h * 0.03, d * 0.2], surface(0x20262e, 0.15, { emissive: 0x2a3f55, emissiveIntensity: 0.35 }))
      break
    }
    case 'wall':
      block([w, h, d], [0, 0, 0], surface(0xcfc9be, 0.95), 0.002)
      block([w, 0.1, d + 0.03], [0, 0, 0], surface(0xe9e5dc, 0.7), 0.004)
      break
    case 'column': {
      const r = Math.min(w, d) / 2
      rod(r * 0.82, h, [0, 0, 0], surface(0xd8d2c6, 0.9))
      for (const y of [0, h - 0.12]) block([w, 0.12, d], [0, y, 0], surface(0xd8d2c6, 0.9))
      break
    }
    case 'counter':
      block([w * 0.97, h - 0.05, d * 0.9], [0, 0, 0], wood(0x76533a))
      block([w, 0.05, d], [0, h - 0.05, 0], surface(0xd9d4ca, 0.35))
      break
    case 'stairs': {
      const steps = Math.max(1, Math.round(h / 0.17))
      for (let i = 0; i < steps; i++) block([w, (h / steps) * (i + 1), d / steps], [0, 0, d / 2 - (d / steps) * (i + 0.5)], surface(0xb8b0a2, 0.9), 0.004)
      break
    }
    case 'car':
    case 'bicycle': {
      // Built along +Z; a project may still hold the older ones, longer along X.
      const long = Math.max(w, d)
      const wide = Math.min(w, d)
      const from = parts.length
      if (look === 'car') vehicle(wide, h, long, own, block, add)
      else bicycle(h, long, own, add)
      if (w > d) return [turned(parts.splice(from), Math.PI / 2)]
      break
    }
    case 'bag':
      block([w, h * 0.72, d], [0, 0, 0], own, 0.03)
      add(new THREE.TorusGeometry(Math.min(w * 0.25, h * 0.28), 0.008, 8, 24, Math.PI), wood(0x4a3527), [0, h * 0.7, 0])
      break
    case 'cup': {
      const r = Math.min(w, d) / 2
      add(new THREE.CylinderGeometry(r, r * 0.8, h, 24, 1, true), surface(0xf2efe8, 0.3, { side: THREE.DoubleSide }), [0, h / 2, 0])
      rod(r * 0.8, 0.005, [0, 0, 0], surface(0xf2efe8, 0.3))
      add(new THREE.TorusGeometry(h * 0.25, 0.006, 8, 16), surface(0xf2efe8, 0.3), [r * 1.1, h * 0.5, 0])
      break
    }
    case 'phone':
      block([w, h, d], [0, 0, 0], surface(0x202124, 0.3), 0.004)
      block([w * 0.92, h * 0.95, 0.001], [0, h * 0.025, d / 2], surface(0x10141a, 0.1, { emissive: 0x3a4b63, emissiveIntensity: 0.5 }), 0.0004)
      break
    default:
      block([w, h, d], [0, 0, 0], own, 0.015)
  }
  return parts
}

type Block = (size: Vec3, at: Vec3, material: THREE.Material, round?: number) => void
type Add = (geometry: THREE.BufferGeometry, material: THREE.Material, at: Vec3, turn?: Vec3) => void

function turned(parts: THREE.Object3D[], yaw: number): THREE.Group {
  const group = new THREE.Group()
  group.add(...parts)
  group.rotation.y = yaw
  return group
}

function vehicle(w: number, h: number, l: number, paint: THREE.Material, block: Block, add: Add): void {
  const r = h * 0.22
  const glass = surface(0x1d242b, 0.1, { metalness: 0.2 })
  const tyre = surface(0x1b1b1c, 0.9)
  block([w, h * 0.42, l], [0, r * 0.8, 0], paint, 0.12)
  block([w * 0.86, h * 0.36, l * 0.5], [0, h * 0.58, -l * 0.05], glass, 0.14)
  block([w * 0.8, h * 0.06, l * 0.36], [0, h * 0.94, -l * 0.06], paint, 0.04)
  for (const x of [-1, 1]) {
    for (const z of [-0.31, 0.31]) add(new THREE.CylinderGeometry(r, r, w * 0.12, 28), tyre, [x * w * 0.45, r, z * l], [0, 0, Math.PI / 2])
    block([w * 0.2, h * 0.08, 0.04], [x * w * 0.34, h * 0.42, l / 2 - 0.01], surface(0xfff6e0, 0.2, { emissive: 0xfff0cc, emissiveIntensity: 0.4 }))
    block([w * 0.2, h * 0.08, 0.04], [x * w * 0.34, h * 0.42, -l / 2 + 0.01], surface(0xa02018, 0.3))
  }
}

function bicycle(h: number, l: number, paint: THREE.Material, add: Add): void {
  const r = l * 0.19
  const dark = surface(0x222222, 0.8)
  const tube = (a: Vec3, b: Vec3, material: THREE.Material, radius = 0.016): void => {
    const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)]
    const turn = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()))
    add(new THREE.CylinderGeometry(radius, radius, from.distanceTo(to), 10), material, from.add(to).multiplyScalar(0.5).toArray(), [turn.x, turn.y, turn.z])
  }
  const [back, front] = [-l / 2 + r, l / 2 - r]
  for (const z of [back, front]) add(new THREE.TorusGeometry(r - 0.02, 0.02, 8, 40), dark, [0, r, z], [0, Math.PI / 2, 0])
  const pedals: Vec3 = [0, r * 0.9, back * 0.1]
  const seat: Vec3 = [0, h * 0.82, back * 0.42]
  const head: Vec3 = [0, h * 0.8, front * 0.72]
  tube([0, r, back], pedals, paint)
  tube([0, r, back], seat, paint)
  tube(pedals, seat, paint)
  tube(pedals, head, paint)
  tube(seat, head, paint)
  tube([0, r, front], [0, h * 0.96, front * 0.62], paint)
  tube([-0.27, h * 0.96, front * 0.6], [0.27, h * 0.96, front * 0.6], dark, 0.013)
  add(new RoundedBoxGeometry(0.14, 0.05, 0.25, 2, 0.02), dark, [0, h * 0.86, back * 0.45])
}
