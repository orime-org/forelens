import { isOver } from './acts.js'
import type { AttachTarget, Operation, SceneData, Vec3 } from './operations.js'

type Of<K extends Operation['op']> = Extract<Operation, { op: K }>

export interface EntityFrame {
  position: Vec3
  yawDeg: number
  // While a change runs this is still the old state; `changing` says what it is becoming and how far along it is (0-1).
  state: string | null
  changing: { to: string; progress: number } | null
  attachedTo: AttachTarget | null
  // The clip started most recently, kept after it ends until another starts: a person who sat down stays seated, also
  // while they do something over it, such as talking on the phone.
  lastClip: string | null
  // While a clip is starting: the one before it and how far the body has got from one to the other (0-1).
  clipFrom?: { clip: string | null; progress: number }
}

// The most frames a body takes from one clip's height to the next: one second at 24 frames a second.
// ponytail: counted in frames, as a scene does not carry its rate here; pass the rate in if projects leave 24-30.
export const POSTURE_FRAMES = 24

// A pure function of (scene, frame): scrubbing, jumping and playing all read the same answer.
export function evaluateFrame(scene: SceneData, frame: number): Record<string, EntityFrame> {
  if (!Number.isInteger(frame)) throw new RangeError(`expected an integer frame, got ${frame}`)
  if (frame < 0 || frame >= scene.lengthFrames) throw new RangeError(`frame ${frame} is outside the scene (0-${scene.lengthFrames - 1})`)
  const result: Record<string, EntityFrame> = {}
  for (const id of Object.keys(scene.entities)) {
    const track = scene.tracks[id] ?? []
    const pick = <K extends Operation['op']>(op: K): Of<K>[] => track.filter((o): o is Of<K> => o.op === op)
    const start = scene.startState.transforms[id] ?? { position: [0, 0, 0] as Vec3, yawDeg: 0 }
    result[id] = {
      ...transformAt(pick('move'), frame, start),
      ...stateAt(pick('change_state'), frame, scene.startState.propStates[id] ?? scene.entities[id]!.states[0] ?? null),
      attachedTo: attachmentAt(pick('attach'), frame, scene.startState.attachments[id] ?? null),
      ...clipAt(
        pick('play_clip').filter((o) => !isOver(scene.entities[id], o.clip)),
        frame,
      ),
    }
  }
  return result
}

function lastStarted<T>(ops: T[], frame: number, startOf: (o: T) => number): T | undefined {
  return ops.filter((o) => startOf(o) <= frame).at(-1)
}

// A scene that opens on a clip opens in its posture, so only a clip started later is changed into.
function clipAt(clips: Of<'play_clip'>[], frame: number): Pick<EntityFrame, 'lastClip' | 'clipFrom'> {
  const started = clips.filter((o) => o.startFrame <= frame)
  const current = started.at(-1)
  if (!current) return { lastClip: null }
  const progress = (frame - current.startFrame) / Math.min(current.frames, POSTURE_FRAMES)
  return { lastClip: current.clip, ...(current.startFrame > 0 && progress < 1 ? { clipFrom: { clip: started.at(-2)?.clip ?? null, progress } } : {}) }
}

function stateAt(changes: Of<'change_state'>[], frame: number, initial: string | null): Pick<EntityFrame, 'state' | 'changing'> {
  const current = changes.find((o) => o.startFrame <= frame && frame < o.endFrame)
  return {
    state: changes.filter((o) => o.endFrame <= frame).at(-1)?.state ?? initial,
    changing: current ? { to: current.state, progress: (frame - current.startFrame) / (current.endFrame - current.startFrame) } : null,
  }
}

function transformAt(moves: Of<'move'>[], frame: number, start: { position: Vec3; yawDeg: number }): { position: Vec3; yawDeg: number } {
  const keys = lastStarted(moves, frame, (o) => o.keys[0]?.frame ?? 0)?.keys
  if (!keys) return { position: [...start.position], yawDeg: start.yawDeg }
  const next = keys.findIndex((k) => k.frame > frame)
  if (next === -1) {
    const last = keys.at(-1)!
    return { position: [...last.position], yawDeg: last.yawDeg }
  }
  const a = keys[next - 1]!
  const b = keys[next]!
  const u = (frame - a.frame) / (b.frame - a.frame)
  const lerp = (x: number, y: number): number => x + (y - x) * u
  return {
    position: [lerp(a.position[0], b.position[0]), lerp(a.position[1], b.position[1]), lerp(a.position[2], b.position[2])],
    yawDeg: lerp(a.yawDeg, b.yawDeg),
  }
}

function attachmentAt(attaches: Of<'attach'>[], frame: number, initial: AttachTarget | null): AttachTarget | null {
  const current = lastStarted(attaches, frame, (o) => o.startFrame)
  if (!current) return initial
  return current.endFrame === undefined || frame < current.endFrame ? current.to : null
}

// The first chain of attachments that loops back on itself at any frame, or null. Attachments only change where an
// attach starts or ends, so those frames (and frame 0) are the only ones that need checking.
export function findAttachmentCycle(scene: SceneData): string[] | null {
  const frames = new Set([0])
  for (const track of Object.values(scene.tracks)) {
    for (const o of track) {
      if (o.op !== 'attach') continue
      frames.add(o.startFrame)
      if (o.endFrame !== undefined) frames.add(o.endFrame)
    }
  }
  for (const frame of frames) {
    if (scene.lengthFrames > 0 && frame >= scene.lengthFrames) continue
    const holderOf = (id: string): string | undefined =>
      attachmentAt(
        (scene.tracks[id] ?? []).filter((o): o is Of<'attach'> => o.op === 'attach'),
        frame,
        scene.startState.attachments[id] ?? null,
      )?.entityId
    for (const id of Object.keys(scene.entities)) {
      const chain = [id]
      for (let next = holderOf(id); next !== undefined; next = holderOf(next)) {
        chain.push(next)
        if (next === id) return chain
        if (chain.length > Object.keys(scene.entities).length) break
      }
    }
  }
  return null
}
