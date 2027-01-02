import { Quaternion } from 'three'
import { cameraPose } from './camera.js'
import { evaluateFrame } from './evaluate.js'
import { poses } from './pose.js'
import type { SceneBundle } from './scene-file.js'
import { resolveSegments, type Segment } from './edit-version.js'
import { verticalFov } from './vendor/blockout/camera.js'

const IMPORTS = '<script type="importmap">{"imports":{"three":"/~three/build/three.module.js","three/addons/":"/~three/examples/jsm/"}}</script>'

// The clock and the dice of a page that draws a shot: both stand where the frame says (`forelensAt`), so whatever is
// read from them, by the page or by a library in it, is the same each time the frame is drawn. The dice start far apart
// from frame to frame, or the first throw of each would be next to nothing. All on one line: an error in the page is told
// by the page's own lines.
const CLOCK = `<script>(() => {
  const RealDate = Date, paint = requestAnimationFrame.bind(window), start = RealDate.UTC(2026, 0, 1);
  let ms = 0, seed = 1;
  performance.now = () => ms;
  Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  window.Date = new Proxy(RealDate, {
    construct: (D, given) => (given.length ? new D(...given) : new D(start + ms)),
    apply: () => new RealDate(start + ms).toString(),
    get: (D, key) => (key === 'now' ? () => start + ms : D[key]),
  });
  window.requestAnimationFrame = (draw) => paint(() => draw(ms));
  window.forelensAt = (at) => { ms = at.seconds * 1000; seed = ((at.frame + 1) * 1000003) % 2147483647 }
})()</script>`.replace(/\n\s*/g, ' ')

// The page with its clock, and with Three.js to import by name, as `three` and `three/addons/…`. The map has to come
// before every module.
export function withThree(html: string): string {
  const first = CLOCK + (/type=["']?importmap/i.test(html) ? '' : IMPORTS)
  return /<head[^>]*>/i.test(html)
    ? html.replace(/<head[^>]*>/i, (head) => head + first)
    : html.replace(/^(\s*<!doctype[^>]*>)?/i, (doctype) => doctype + first)
}

// What a page that draws a shot is told for one frame of it: the time, and where the scene has its camera and
// everything in it, so what the page draws lines up with the shots before and after.
export interface ShotFrame {
  frame: number
  frames: number
  seconds: number
  fps: number
  width: number
  height: number
  // The scene's own frame, which its actions and sounds are timed by.
  sceneFrame: number
  // `roll` is how far the picture leans, in degrees: camera.lookAt(target), then camera.rotateZ of it.
  camera: { position: number[]; target: number[]; fov: number; roll: number }
  things: Record<string, { position: number[]; quaternion: number[] }>
}

export function shotOf(b: SceneBundle, shotId: string): Segment {
  const shot = resolveSegments(b.cut, b.scene.lengthFrames).find((s) => s.shotId === shotId)
  if (!shot) throw new Error(`the final cut has no shot ${shotId}; its shots are ${b.cut.shots.map((s) => s.shotId).join(', ')}`)
  return shot
}

export function shotFrames(b: SceneBundle, shot: Segment): ShotFrame[] {
  const { fps, width, height } = b
  const camera = b.cameras.find((c) => c.id === shot.cameraId)!
  const frames = shot.endFrame - shot.startFrame
  return Array.from({ length: frames }, (_, frame) => {
    const sceneFrame = shot.startFrame + frame
    const { position, target, focalLength } = cameraPose(camera, sceneFrame, fps)
    const things = Object.fromEntries(
      Object.entries(poses(evaluateFrame(b.scene, sceneFrame), b.shapes, b.world.gravity)).map(([id, p]) => [
        id,
        { position: p.position.toArray(), quaternion: p.quaternion.toArray() },
      ]),
    )
    return {
      frame,
      frames,
      seconds: frame / fps,
      fps,
      width,
      height,
      sceneFrame,
      camera: { position, target, fov: (verticalFov(camera.sensor, focalLength, width / height) * 180) / Math.PI, roll: camera.roll ?? 0 },
      things,
    }
  })
}

// How many instants make one blurred picture, and for what part of a frame they are spread out: a film camera's shutter
// of 180 degrees. ponytail: what goes more than about 60 pixels in a frame begins to show as steps; take more instants
// where that is seen.
const INSTANTS = 16
const OPEN = 0.5

// The further instants of a frame while the shutter is open: the time goes on, and with it the scene's camera and things,
// on the straight way to the next frame (in the last frame, on the way they came). `frame` stays, and the dice with it,
// so grain is not rubbed out.
export function whileOpen(frames: ShotFrame[], index: number): ShotFrame[] {
  const at = frames[index]!
  const [a, b, on] = frames[index + 1] ? [at, frames[index + 1]!, 0] : [frames[index - 1] ?? at, at, 1]
  return Array.from({ length: INSTANTS - 1 }, (_, i) => {
    const gone = (OPEN * (i + 1)) / INSTANTS
    const way = (x: number, y: number): number => x + (y - x) * (on + gone)
    const place = (x: number[], y: number[]): number[] => x.map((v, k) => way(v, y[k]!))
    return {
      ...at,
      seconds: at.seconds + gone / at.fps,
      camera: {
        position: place(a.camera.position, b.camera.position),
        target: place(a.camera.target, b.camera.target),
        fov: way(a.camera.fov, b.camera.fov),
        roll: at.camera.roll,
      },
      things: Object.fromEntries(
        Object.entries(at.things).map(([id, own]) => {
          const [from, to] = [a.things[id] ?? own, b.things[id] ?? own]
          const turned = new Quaternion().fromArray(from.quaternion).slerp(new Quaternion().fromArray(to.quaternion), on + gone)
          return [id, { position: place(from.position, to.position), quaternion: turned.toArray() }]
        }),
      ),
    }
  })
}
