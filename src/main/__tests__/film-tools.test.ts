import { describe, expect, it } from 'vitest'
import { readingSample } from '../../shared/samples/reading.js'
import { actionFrames, sceneFields } from '../film-tools.js'

describe('what the filming agent is told about scene files', () => {
  it('names every kind of action with its fields', () => {
    const told = sceneFields()
    for (const op of ['play_clip', 'move', 'attach', 'reach', 'change_state', 'go']) expect(told).toContain(`"const":"${op}"`)
    expect(told).toContain('"clipHeights"')
  })

  it('says when each action takes place', () => {
    const b = readingSample()
    const [id, span] = Object.entries(b.spans)[0]!
    expect(actionFrames(b)).toMatch(new RegExp(`${id} \\(\\w+\\) ${span.startFrame}-`))
  })
})
