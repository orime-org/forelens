import type { AttachTarget, Operation, SceneData, Vec3 } from './operations.js'

type Of<K extends Operation['op']> = Extract<Operation, { op: K }>

export interface EntityFrame {
  position: Vec3
  yawDeg: number
  state: string | null
  attachedTo: AttachTarget | null
  clip: { name: string; localFrame: number; loop: boolean } | null
  reach: { limb: Of<'reach'>['limb']; target: Of<'reach'>['target']; weight: number }[]
}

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
      state: lastStarted(pick('set_state'), frame, (o) => o.frame)?.state ?? scene.startState.propStates[id] ?? null,
      attachedTo: attachmentAt(pick('attach'), frame, scene.startState.attachments[id] ?? null),
      clip: clipAt(pick('play_clip'), frame),
      reach: pick('reach')
        .filter((o) => frame >= o.startFrame && frame < o.startFrame + o.frames)
        .map((o) => ({ limb: o.limb, target: o.target, weight: (frame - o.startFrame) / o.frames })),
    }
  }
  return result
}

function lastStarted<T>(ops: T[], frame: number, startOf: (o: T) => number): T | undefined {
  return ops.filter((o) => startOf(o) <= frame).at(-1)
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
  return { position: [lerp(a.position[0], b.position[0]), lerp(a.position[1], b.position[1]), lerp(a.position[2], b.position[2])], yawDeg: lerp(a.yawDeg, b.yawDeg) }
}

function attachmentAt(attaches: Of<'attach'>[], frame: number, initial: AttachTarget | null): AttachTarget | null {
  const current = lastStarted(attaches, frame, (o) => o.startFrame)
  if (!current) return initial
  return current.endFrame === undefined || frame < current.endFrame ? current.to : null
}

function clipAt(clips: Of<'play_clip'>[], frame: number): EntityFrame['clip'] {
  const current = lastStarted(clips, frame, (o) => o.startFrame)
  if (!current) return null
  return { name: current.clip, localFrame: Math.min(frame - current.startFrame, current.frames), loop: current.loop ?? false }
}
