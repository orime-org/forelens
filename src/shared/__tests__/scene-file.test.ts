import { describe, expect, it } from 'vitest'
import { readingSample } from '../samples/reading.js'
import { REAL_WORLD } from '../world.js'
import { editTracks, fromSample, SceneFileSchema, toBundle, type SceneFile } from '../scene-file.js'
import type { IntentOperation } from '../operations.js'

const project = { fps: 24, width: 1920, height: 1080, world: REAL_WORLD }

function file(change: (f: SceneFile) => void): ReturnType<typeof fromSample> {
  const built = fromSample(readingSample())
  change(built.file)
  return built
}

describe('reading a scene file', () => {
  it('sorts each track', () => {
    const { file: f, prefabs } = file((f) => {
      f.tracks.lin = [...f.tracks.lin!].reverse()
    })
    const scene = toBundle(project, f, prefabs).scene
    const starts = scene.tracks.lin!.map((o) => ('startFrame' in o ? o.startFrame : o.keys[0]!.frame))
    expect(starts).toEqual([...starts].sort((a, b) => a - b))
  })

  it('refuses an operation filed under another entity', () => {
    const bad = file((f) => {
      f.tracks.mei = [...f.tracks.mei!, ...f.tracks.letter!]
      delete f.tracks.letter
    })
    expect(() => toBundle(project, bad.file, bad.prefabs)).toThrow(/tracks\.mei holds an operation for letter/)
  })

  it('refuses a start attachment to a point that does not exist, and a start state a prop does not have', () => {
    const point = file((f) => {
      f.startState.attachments = { letter: { entityId: 'lin', point: 'pocket' } }
    })
    expect(() => toBundle(project, point.file, point.prefabs)).toThrow(/lin has no attach point pocket/)
    const state = file((f) => {
      f.startState.propStates = { letter: 'burnt' }
    })
    expect(() => toBundle(project, state.file, state.prefabs)).toThrow(/letter has no state burnt/)
  })

  it('applies the action rules to what it reads', () => {
    const bad = file((f) => f.tracks.letter!.push({ op: 'change_state', entityId: 'letter', state: 'burnt', startFrame: 10, endFrame: 10 }))
    expect(() => toBundle(project, bad.file, bad.prefabs)).toThrow(/letter has no state burnt/)
  })

  it('refuses start attachments that form a cycle', () => {
    const bad = file((f) => {
      f.startState.attachments = { lin: { entityId: 'mei', point: 'hand_l' }, mei: { entityId: 'lin', point: 'hand_l' } }
    })
    expect(() => toBundle(project, bad.file, bad.prefabs)).toThrow(/attachment cycle/)
  })

  it('refuses two cameras with the same id', () => {
    const { file: f } = file((f) => {
      f.cameras.push({ ...f.cameras[0]!, position: [0, 1, 0] })
    })
    expect(SceneFileSchema.safeParse(f).success).toBe(false)
  })

  it('refuses an entity with no start position and a start position for an unknown entity', () => {
    const missing = file((f) => {
      delete f.startState.transforms.chair
    })
    expect(() => toBundle(project, missing.file, missing.prefabs)).toThrow(/chair has no start position/)
    const unknown = file((f) => {
      f.startState.transforms.ghost = { position: [0, 0, 0], yawDeg: 0 }
    })
    expect(() => toBundle(project, unknown.file, unknown.prefabs)).toThrow(/ghost is not in this scene/)
  })

  it('refuses a prefab id that is not a plain name', () => {
    const { file: f } = file((f) => {
      f.entities.chair!.prefab = '../../outside/secret'
    })
    expect(SceneFileSchema.safeParse(f).success).toBe(false)
  })

  it('reads the room from the scene file, and works one out for a file written before rooms were stored', () => {
    const stored = file(() => {})
    expect(toBundle(project, stored.file, stored.prefabs).room).toEqual(stored.file.room)
    const older = file((f) => {
      delete (f as { room?: unknown }).room
    })
    const room = toBundle(project, older.file, older.prefabs).room!
    expect(room.openings).toEqual([])
    expect(room.max[1]).toBe(2.8)
  })
})

describe('a scene written before changes of state had an actor and a duration', () => {
  it('reads set_state as a change made at once by nobody, and writes the new form', () => {
    const { file: f, prefabs } = file((f) => {
      f.tracks.letter = []
      // What started on the letter's actions starts on their frames.
      const spans = readingSample().spans
      for (const o of [...Object.values(f.tracks).flat(), ...f.editVersions.flatMap((v) => v.shots), ...f.sounds] as {
        startFrame?: number
        after?: { id: string }
        with?: { id: string }
      }[]) {
        const on = o.after ?? o.with
        if (
          on &&
          !Object.values(f.tracks)
            .flat()
            .some((x) => x.id === on.id)
        ) {
          o.startFrame = o.after ? spans[on.id]!.endFrame : spans[on.id]!.startFrame
          delete o.after
          delete o.with
        }
      }
    })
    const old = JSON.parse(JSON.stringify(f)) as { tracks: Record<string, unknown[]>; waivers?: unknown }
    old.tracks.letter = [{ op: 'set_state', entityId: 'letter', frame: 120, state: 'open' }]
    delete old.waivers
    const read = SceneFileSchema.parse(old)
    expect(read.tracks.letter).toEqual([{ op: 'change_state', entityId: 'letter', state: 'open', startFrame: 120, endFrame: 120 }])
    expect(read.waivers).toEqual([])
    expect(toBundle(project, read, prefabs).scene.tracks.letter).toEqual(read.tracks.letter)
  })
})

describe('what a bundle carries for the picture and the check', () => {
  const waiver = { id: 'w1', rule: 'untouched', entityId: 'door', startFrame: 0, endFrame: 10, reason: 'the wind blows it open' } as const

  it('brings the world and the story reasons along, and they survive a round trip', () => {
    const { file: f, prefabs } = file((f) => {
      f.waivers = [waiver]
    })
    const bundle = toBundle({ ...project, world: { ...REAL_WORLD, gravity: -9.81 } }, SceneFileSchema.parse(f), prefabs)
    expect(bundle.world.gravity).toBe(-9.81)
    expect(bundle.waivers).toEqual([waiver])
    expect(fromSample(bundle).file.waivers).toEqual([waiver])
  })

  it('refuses an empty reason', () => {
    const { file: f } = file((f) => {
      f.waivers = [{ ...waiver, reason: '  ' }]
    })
    expect(SceneFileSchema.safeParse(f).success).toBe(false)
  })
})

describe('changing an action written with a pace', () => {
  it('moves what follows it when its pace changes, and refuses a change the reader would refuse', () => {
    const { file: f, prefabs } = file(() => {})
    const before = toBundle(project, f, prefabs)
    const walk = before.written.scene.tracks.lin!.find((o) => o.id === 'linWalk')!
    const slower = editTracks(project, f, prefabs, { set: { ...walk, pace: 'slow' } as IntentOperation })
    const after = toBundle(project, slower, prefabs)
    expect(after.spans.linSit!.startFrame).toBeGreaterThan(before.spans.linSit!.startFrame)
    expect(after.cut.shots.find((s) => s.shotId === 's3')!.startFrame).toBe(after.spans.linReach!.endFrame)
    expect(after.scene.lengthFrames).toBeGreaterThan(before.scene.lengthFrames)
    expect(() => editTracks(project, f, prefabs, { remove: 'linWalk' })).toThrow(/linSit/)
    expect(() => editTracks(project, f, prefabs, { set: { ...walk, pace: 'gallop' } as IntentOperation })).toThrow(/no pace gallop/)
  })
})

describe('refusals say what they are about', () => {
  const fmt = project
  it('names the shots, the actions and the code of each refusal', async () => {
    const { Refusal } = await import('../refusal.js')
    const { file: f, prefabs } = file(() => {})
    const b = toBundle(fmt, f, prefabs)
    const push = b.written.scene.tracks.door!.find((o) => o.id === 'doorSwing')!
    const caught = (run: () => unknown): InstanceType<typeof Refusal> => {
      try {
        run()
      } catch (e) {
        if (e instanceof Refusal) return e
        throw e
      }
      throw new Error('not refused')
    }
    // The door's swing made short enough that two cut points land on one frame.
    const together = caught(() => editTracks(fmt, f, prefabs, { set: { ...push, frames: 20 } as IntentOperation }))
    expect(together.code).toBe('shotsTogether')
    expect([together.params.shot, together.params.other].sort()).toEqual(['s4', 's5'])
    const followed = caught(() => editTracks(fmt, f, prefabs, { remove: 'linWalk' }))
    expect(followed).toMatchObject({ code: 'followed', params: { action: 'linWalk' } })
    expect(caught(() => editTracks(fmt, f, prefabs, { set: { ...push, after: { id: 'nothing' } } as IntentOperation })).code).toBe('startsOnMissing')
  })
})

describe('changing an action in a scene file without a stored room', () => {
  it('keeps the room the scene had before the change, as the main process does', () => {
    const { file: f, prefabs } = file((f) => {
      delete f.room
    })
    const before = toBundle(project, f, prefabs).room
    const walk = f.tracks.lin!.find((o) => o.id === 'linWalk')! as Extract<IntentOperation, { op: 'go' }>
    const edited = editTracks(project, f, prefabs, { set: { ...walk, path: [walk.path![0]!, [6, 0, 0.75]] } })
    expect(edited.room).toEqual(before)
  })
})
