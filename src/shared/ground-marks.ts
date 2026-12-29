import { Vector3 } from 'three'
import { z } from 'zod'
import { evaluateFrame } from './evaluate.js'
import type { SceneData } from './operations.js'
import { poses } from './pose.js'
import type { Shape, Shapes } from './prefab.js'

// Snow, mud and sand keep what went over them: footprints where somebody walked, lines where something rolled. Nobody
// writes them: they follow from who goes where, are there from the frame they are made, and stay for the scenes after.

const At = z.tuple([z.number(), z.number()])
export const SoftGroundSchema = z.object({
  of: z.enum(['snow', 'mud', 'sand']),
  from: At.describe('One corner, [x, z] in metres'),
  to: At.describe('The corner across from it'),
  y: z.number().default(0).describe('How high it lies, in metres'),
})
export type SoftGround = z.infer<typeof SoftGroundSchema>

export const GroundMarkSchema = z.object({
  frame: z.number(),
  of: SoftGroundSchema.shape.of,
  // Who or what left it.
  by: z.string(),
  position: z.tuple([z.number(), z.number(), z.number()]),
  // Which way it points, in degrees about up, as a thing's facing.
  yawDeg: z.number(),
  long: z.number(),
  wide: z.number(),
})
export type GroundMark = z.infer<typeof GroundMarkSchema>

// Metres between two marks of a wheel, each longer than that, so that they make one line.
const ROLL = 0.12

// Where a thing touches the ground when it is moved, right and forward of its middle; none when it leaves no mark.
function wheelsOf({ wheels, look, size: [w, , d] }: Shape): [number, number][] {
  if (wheels) return wheels
  if (look === 'bicycle') return [-0.3, 0.3].map((z) => [0, z * d])
  if (look === 'car') return [-0.42, 0.42].flatMap((x) => [-0.3, 0.3].map((z): [number, number] => [x * w, z * d]))
  return []
}

// ponytail: a step is worked out from height and speed, not taken from the feet the preview draws, and an animal leaves
// the prints of a person; read the feet of the drawn body when a close picture of one has to agree.
const stepOf = (height: number, speed: number): number => Math.min(1.2, Math.max(0.3, 0.41 * height * Math.sqrt(speed / 1.35)))

export function groundMarks(
  { scene, shapes, fps, world }: { scene: SceneData; shapes: Shapes; fps: number; world: { gravity: number } },
  soft: SoftGround[],
): GroundMark[] {
  if (soft.length === 0) return []
  const within = (x: number, z: number): SoftGround | undefined =>
    soft.findLast(
      ({ from, to }) => x >= Math.min(from[0], to[0]) && x <= Math.max(from[0], to[0]) && z >= Math.min(from[1], to[1]) && z <= Math.max(from[1], to[1]),
    )
  const marks: GroundMark[] = []
  // Each foot or wheel that leaves marks, where it was on the frame before and how far it has come since its last mark.
  const last: Record<string, { x: number; z: number; since: number; left: boolean }> = {}
  const pass = (key: string, frame: number, x: number, z: number, every: number, leave: (x: number, z: number, along: number, left: boolean) => void): void => {
    const was = (last[key] ??= { x, z, since: every, left: true })
    const far = Math.hypot(x - was.x, z - was.z)
    if (far > 1e-4) {
      const along = Math.atan2(x - was.x, z - was.z)
      for (let gone = every - was.since; gone <= far; gone += every) {
        leave(was.x + Math.sin(along) * gone, was.z + Math.cos(along) * gone, along, was.left)
        was.left = !was.left
        was.since = -gone
      }
      was.since += far
    }
    was.x = x
    was.z = z
  }
  const put = (frame: number, by: string, x: number, y: number, z: number, yaw: number, long: number, wide: number): void => {
    const ground = within(x, z)
    // A foot on a pedal or a wheel lifted off the ground touches nothing.
    if (ground && Math.abs(y - ground.y) < 0.08) marks.push({ frame, of: ground.of, by, position: [x, ground.y, z], yawDeg: (yaw * 180) / Math.PI, long, wide })
  }
  for (let frame = 0; frame < scene.lengthFrames; frame++) {
    const at = evaluateFrame(scene, frame)
    const placed = poses(at, shapes, world.gravity)
    for (const [id, entity] of Object.entries(scene.entities)) {
      const shape = shapes[id]
      const pose = placed[id]
      if (!shape || !pose) continue
      const { x, y, z } = pose.position
      if (entity.kind === 'character') {
        // Whoever rides or is carried walks nowhere.
        if (at[id]!.attachedTo) {
          delete last[id]
          continue
        }
        const height = shape.size[1]
        const was = last[id]
        const step = stepOf(height, was ? Math.hypot(x - was.x, z - was.z) * fps : 0)
        pass(id, frame, x, z, step, (px, pz, along, left) => {
          const side = (left ? 1 : -1) * 0.055 * height
          put(frame, id, px + Math.cos(along) * side, y, pz - Math.sin(along) * side, (at[id]!.yawDeg * Math.PI) / 180, 0.16 * height, 0.06 * height)
        })
        continue
      }
      wheelsOf(shape).forEach(([right, forward], i) => {
        const touch = new Vector3(right, 0, forward).applyQuaternion(pose.quaternion).add(pose.position)
        pass(`${id}/${i}`, frame, touch.x, touch.z, ROLL, (px, pz, along) =>
          put(frame, id, px, touch.y, pz, along, ROLL * 2.5, shape.look === 'car' ? 0.2 : 0.05),
        )
      })
    }
  }
  return marks
}
