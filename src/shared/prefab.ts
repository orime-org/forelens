import type { Vec3 } from './operations.js'

// A point another entity can be attached to; what is attached takes the point's position and facing.
export interface AttachPoint {
  position: Vec3
  rotationDeg: Vec3
}

// White-model shape of a prefab: real size in metres and attach points in its local frame (design 6.2).
export interface Shape {
  size: Vec3
  attachPoints: Record<string, AttachPoint>
}
export type Shapes = Record<string, Shape>
