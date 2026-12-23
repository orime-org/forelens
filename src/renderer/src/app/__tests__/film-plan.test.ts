import { describe, expect, it } from 'vitest'
import { instructionsFor } from '../agent-runs.js'
import { BreakdownSchema } from '../breakdown.js'
import { newProjectWorkspace, workspaceReducer } from '../workspace.js'

const text = (key: string): string => key
const apply = (raw: object, ws = newProjectWorkspace('a story', text)): typeof ws => workspaceReducer(ws, { type: 'applyBreakdown', breakdown: BreakdownSchema.parse(raw) })
const planned = { style: 'live action, muted greens', aspect: '9:16', music: 'one cello', scenes: [{ title: 'Letter', light: 'one warm lamp', music: 'silent' }] }

describe('the film plan', () => {
  it('sets the look, the picture size and the light of each scene', () => {
    const ws = apply(planned)
    expect(ws.project).toMatchObject({ style: 'live action, muted greens', music: 'one cello', format: { width: 1080, height: 1920 } })
    expect(ws.scenes[0]).toMatchObject({ light: 'one warm lamp', music: 'silent' })
  })
  it('keeps what a later breakdown leaves out or gets wrong', () => {
    const ws = apply({ aspect: '5:4', scenes: [{ title: 'Letter' }] }, apply(planned))
    expect(ws.project).toMatchObject({ style: 'live action, muted greens', music: 'one cello', format: { width: 1080, height: 1920 } })
    expect(ws.scenes[0]).toMatchObject({ light: 'one warm lamp', music: 'silent' })
  })
  it('reaches every agent once it is agreed', () => {
    const ws = apply(planned)
    for (const a of ws.agents) {
      const told = instructionsFor(ws, a.id)
      expect(told).toContain('Style: live action, muted greens')
      expect(told).toContain('Picture shape: 9:16 (1080x1920)')
      expect(told).toContain('Light: one warm lamp')
    }
    const director = newProjectWorkspace('a story', text)
    expect(instructionsFor(director, director.agents.find((a) => a.template === 'director')!.id)).toContain('no agreed plan yet')
  })
})
