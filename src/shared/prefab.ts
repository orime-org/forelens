import type { Vec3 } from './operations.js'

// White-model shape of a prefab: real size in metres and attach points in its local frame (design 6.2).
export interface Shape {
  size: Vec3
  attachPoints: Record<string, Vec3>
}
export type Shapes = Record<string, Shape>
