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
  it('sorts each track and files every operation under its own entity', () => {
    const { file: f, prefabs } = file((f) => {
      f.tracks.lin = [...f.tracks.lin!].reverse()
      f.tracks.mei = [...f.tracks.mei!, f.tracks.letter![0]!]
      delete f.tracks.letter
    })
    const scene = toBundle(project, f, prefabs).scene
    const starts = scene.tracks.lin!.map((o) => ('startFrame' in o ? o.startFrame : o.op === 'move' ? o.keys[0]!.frame : o.frame))
    expect(starts).toEqual([...starts].sort((a, b) => a - b))
    expect(scene.tracks.letter).toEqual(readingSample().scene.tracks.letter)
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
