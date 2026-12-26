import { describe, expect, it } from 'vitest'
import { readingSample } from '../../shared/samples/reading.js'
import { actionFrames, sceneFields, strangers } from '../scene-words.js'
import { shapeProblem } from '../clip-input.js'

describe('what the filming agent is told about scene files', () => {
  it('names every kind of action with its fields', () => {
    const told = sceneFields()
    for (const op of ['play_clip', 'move', 'attach', 'reach', 'change_state', 'go']) expect(told).toContain(`"const":"${op}"`)
    expect(told).toContain('"clipHeights"')
  })

  it('says which people have a name that no actor plays', () => {
    const b = readingSample()
    const crew = (...cast: string[]): unknown => ({ agents: [{ name: 'Director' }, ...cast.map((boundEntityId) => ({ boundEntityId }))] })
    expect(strangers(b, crew('林', 'Mei'))).toContain('"Lin" (lin) is not the name of a character with an actor, who are: 林, Mei')
    expect(strangers(b, crew('Lin', 'mei'))).toBe('')
    expect(strangers(b, crew())).toBe('')
    expect(strangers(b, null)).toBe('')
  })

  it('says when each action takes place', () => {
    const b = readingSample()
    const [id, span] = Object.entries(b.spans)[0]!
    expect(actionFrames(b)).toMatch(new RegExp(`${id} \\(\\w+\\) ${span.startFrame}-`))
  })

  it('names the pictures the video model would turn down for their size', () => {
    const at = (width: number, height: number) => shapeProblem([{ file: 'a.png', width, height }])
    expect([at(300, 300), at(6000, 2400), at(400, 1000)]).toEqual([null, null, null])
    expect(at(576, 296)).toContain('a.png (576x296)')
    expect([at(6001, 3000), at(1000, 390), at(300, 800)]).not.toContain(null)
  })
})
