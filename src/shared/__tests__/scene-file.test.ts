import { describe, expect, it } from 'vitest'
import { readingSample } from '../samples/reading.js'
import { fromSample, toBundle, type SceneFile } from '../scene-file.js'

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
})
