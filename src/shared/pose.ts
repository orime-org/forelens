import { Euler, MathUtils, Quaternion, Vector3 } from 'three'
import type { EntityFrame } from './evaluate.js'
import type { Vec3 } from './operations.js'
import type { Shape, Shapes } from './prefab.js'

// Where an entity stands and how it is turned: `position` is the point its feet or underside rest on.
export interface Pose {
  position: Vector3
  quaternion: Quaternion
}

// The preview, the export and the physics check all place things here, so they agree on every frame. Up is against
// gravity: when gravity points up, everything standing free is turned over about the way it faces.
export function poses(frame: Record<string, EntityFrame>, shapes: Shapes, gravity: number): Record<string, Pose> {
  const result: Record<string, Pose> = {}
  const place = (id: string, chain: string[]): Pose | undefined => {
    if (result[id]) return result[id]
    if (chain.includes(id)) throw new Error(`attachment cycle: ${[...chain, id].join(' -> ')}`)
    const f = frame[id]
    if (!f) return undefined
    if (!f.attachedTo) {
      const turned = gravity < 0 && !shapes[id]?.fixed
      return (result[id] = {
        position: new Vector3(...f.position),
        quaternion: new Quaternion().setFromEuler(new Euler(0, MathUtils.degToRad(f.yawDeg), turned ? Math.PI : 0)),
      })
    }
    const { entityId, point } = f.attachedTo
    const holder = place(entityId, [...chain, id])
    const at = shapes[entityId]?.attachPoints[point]
    if (!holder || !at) throw new Error(`${entityId} has no attach point ${point}`)
    // What is worn or carried on the body comes down with it when it sits or lies; the hands stay where they are held.
    const lowered = /hand/.test(point) ? 0 : Math.max(0, shapes[entityId]!.size[1] - sizeAt(shapes[entityId]!, frame[entityId]!)[1])
    return (result[id] = {
      position: new Vector3(at.position[0], shapes[entityId]?.clipHeights ? Math.max(0, at.position[1] - lowered) : at.position[1], at.position[2])
        .applyQuaternion(holder.quaternion)
        .add(holder.position),
      quaternion: holder.quaternion.clone().multiply(new Quaternion().setFromEuler(new Euler(...(at.rotationDeg.map((d) => MathUtils.degToRad(d)) as Vec3)))),
    })
  }
  for (const id of Object.keys(frame)) place(id, [])
  return result
}

const stateSize = (shape: Shape, state: string | null): Vec3 => (state !== null && shape.stateSizes?.[state]) || shape.size

// The size shown on a frame: a prop changing state is between the sizes of its two states, and a person is as tall as
// the clip last started makes them (a seated clip keeps them low until another starts), getting there as it starts.
export function sizeAt(shape: Shape, f: EntityFrame): Vec3 {
  const [w, h, d] = stateSize(shape, f.state)
  if (f.changing && shape.stateSizes) {
    const to = stateSize(shape, f.changing.to)
    const u = f.changing.progress
    return [MathUtils.lerp(w, to[0], u), MathUtils.lerp(h, to[1], u), MathUtils.lerp(d, to[2], u)]
  }
  const heightOf = (clip: string | null): number => (clip !== null && shape.clipHeights?.[clip]) || h
  const height = heightOf(f.lastClip)
  return [w, f.clipFrom ? MathUtils.lerp(heightOf(f.clipFrom.clip), height, MathUtils.smoothstep(f.clipFrom.progress, 0, 1)) : height, d]
}
