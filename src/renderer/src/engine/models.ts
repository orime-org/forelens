import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

// Reads a model file of the open project; set by the window for the project it shows, unset for the sample.
let reader: ((file: string) => Promise<Uint8Array>) | null = null
export const setModelReader = (read: ((file: string) => Promise<Uint8Array>) | null): void => {
  reader = read
}

// The scene of a glTF binary in the project, or null when it cannot be read; the preview shows the rest of the scene.
export async function loadModel(file: string): Promise<THREE.Object3D | null> {
  if (!reader) return null
  try {
    const bytes = await reader(file)
    const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '')
    return gltf.scene
  } catch {
    return null
  }
}
