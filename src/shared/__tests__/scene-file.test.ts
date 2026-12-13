import { describe, expect, it } from 'vitest'
import { readingSample } from '../samples/reading.js'
import { fromSample, SceneFileSchema, toBundle, type SceneFile } from '../scene-file.js'

const project = { fps: 24, width: 1920, height: 1080 }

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
    const starts = scene.tracks.lin!.map((o) => ('startFrame' in o ? o.startFrame : o.op === 'move' ? o.keys[0]!.frame : o.frame))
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
    const bad = file((f) => f.tracks.letter!.push({ op: 'set_state', entityId: 'letter', frame: 10, state: 'burnt' }))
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
    const room = toBundle(project, older.file, older.prefabs).room
    expect(room.openings).toEqual([])
    expect(room.max[1]).toBe(2.8)
  })

  it('refuses a position outside the room unless it stands beyond a doorway', () => {
    const outside = file((f) => {
      f.room = { min: [-3, 0, -1.2], max: [3, 2.8, 3], openings: [{ wall: 'minZ', from: -2, to: -1, height: 2.1 }] }
      f.startState.transforms.chair!.position = [0, 0, -2]
    })
    expect(SceneFileSchema.safeParse(outside.file).success).toBe(false)
    const beyondDoor = file((f) => {
      f.room = { min: [-3, 0, -1.2], max: [3, 2.8, 3], openings: [{ wall: 'minZ', from: -2, to: -1, height: 2.1 }] }
      f.startState.transforms.chair!.position = [-1.5, 0, -2]
    })
    expect(SceneFileSchema.safeParse(beyondDoor.file).success).toBe(true)
  })

  // The reader plays the scene and checks every step it shows, so these go through toBundle, which both reading a
  // scene and writing an operation pass through.
  const walls = (change: (f: SceneFile) => void): (() => unknown) => {
    const { file: f, prefabs } = file(change)
    return () => toBundle(project, f, prefabs)
  }

  it('refuses a move that walks through a wall between two keys', () => {
    expect(walls((f) => {
      f.tracks.mei = [{ op: 'move', entityId: 'mei', keys: [{ frame: 60, position: [-1.5, 0, -1.8], yawDeg: 0 }, { frame: 100, position: [3, 0, 3], yawDeg: 0 }] }]
    })).toThrow(/mei goes through a wall/)
  })

  it('refuses a jump through a wall from the start position into a move, or from one move into the next', () => {
    expect(walls((f) => {
      f.tracks.mei = [{ op: 'move', entityId: 'mei', keys: [{ frame: 60, position: [2, 0, -0.6], yawDeg: 0 }] }]
    })).toThrow(/mei goes through a wall/)
    expect(walls((f) => {
      f.tracks.mei = [
        { op: 'move', entityId: 'mei', keys: [{ frame: 60, position: [-1.5, 0, -2.5], yawDeg: 0 }] },
        { op: 'move', entityId: 'mei', keys: [{ frame: 90, position: [2, 0, -0.6], yawDeg: 0 }] },
      ]
    })).toThrow(/mei goes through a wall/)
  })

  it('checks the path a later move cuts short, as it is played', () => {
    // The first move heads for the doorway's far side through the solid wall until the second move takes over.
    expect(walls((f) => {
      f.startState.transforms.tao!.position = [2, 0, -1]
      f.tracks.tao = [
        { op: 'move', entityId: 'tao', keys: [{ frame: 0, position: [2, 0, -1], yawDeg: 0 }, { frame: 100, position: [-1.5, 0, -3], yawDeg: 0 }] },
        { op: 'move', entityId: 'tao', keys: [{ frame: 50, position: [-1.5, 0, 0], yawDeg: 0 }, { frame: 80, position: [-1.5, 0, 0], yawDeg: 0 }] },
      ]
    })).toThrow(/tao goes through a wall/)
  })

  it('accepts overlapping moves whose played path stays clear of the walls', () => {
    expect(walls((f) => {
      f.startState.transforms.tao!.position = [-1.5, 0, 0]
      f.tracks.tao = [
        { op: 'move', entityId: 'tao', keys: [{ frame: 0, position: [-1.5, 0, 0], yawDeg: 0 }, { frame: 100, position: [-1.5, 0, -3], yawDeg: 0 }] },
        { op: 'move', entityId: 'tao', keys: [{ frame: 10, position: [-1.5, 0, 0], yawDeg: 0 }, { frame: 40, position: [3, 0, -1], yawDeg: 0 }] },
      ]
    })).not.toThrow()
  })

  it('follows a held prop with whoever holds it, so putting it down cannot carry it through a wall', () => {
    // Mei waits outside in front of the doorway holding the letter, which then drops back to the table inside.
    expect(walls((f) => {
      f.startState.transforms.mei!.position = [-1.5, 0, -10]
      f.tracks.letter = [{ op: 'attach', entityId: 'letter', to: { entityId: 'mei', point: 'hand_r' }, startFrame: 0, endFrame: 50 }, ...f.tracks.letter!]
    })).toThrow(/letter goes through a wall/)
  })
})

