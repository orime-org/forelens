import { useEffect, useRef, type JSX } from 'react'
import * as THREE from 'three'

export function Viewport(): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x202020)
    scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2))
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x8899aa })))
    const camera = new THREE.PerspectiveCamera(40, canvas.clientWidth / canvas.clientHeight, 0.1, 100)
    camera.position.set(3, 2, 4)
    camera.lookAt(0, 0, 0)
    renderer.render(scene, camera)
    return () => renderer.dispose()
  }, [])
  return <canvas ref={ref} data-testid="viewport" style={{ width: '100vw', height: '100vh', display: 'block' }} />
}
