import { describe, expect, it } from 'vitest'
import { instructionsFor, turnMessage } from '../agent-runs.js'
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
  it('gives a character an actor, but not again once the user had the actor removed', () => {
    const cast = { ...planned, characters: [{ name: 'Mei' }, { name: 'Lin' }] }
    const actors = (ws: ReturnType<typeof apply>): string[] => ws.agents.filter((a) => a.template === 'actor').map((a) => a.name)
    const ws = apply(cast)
    expect(actors(ws)).toEqual(['Mei', 'Lin'])
    const without = workspaceReducer(ws, { type: 'changeCrew', add: [], remove: [ws.agents.find((a) => a.name === 'Mei')!.id, 'director'] })
    expect(actors(apply(cast, without))).toEqual(['Lin'])
    expect(without.agents[0]!.id).toBe('director')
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
  it('goes with every message to the director as the task table stands, and to nobody else', () => {
    const ws = workspaceReducer(newProjectWorkspace('a story', text), { type: 'setSteps', steps: [{ title: 'Pictures of Mei', who: 'Tony', state: 'awaiting_user' }] })
    const told = ws.agents.map((a) => {
      const said = workspaceReducer(ws, { type: 'send', agentId: a.id, text: 'go on', attachments: [] })
      return [a.template, turnMessage(said, said.messages.at(-1)!.taskId!).includes('- [awaiting_user] Pictures of Mei (Tony)')]
    })
    expect(told).toEqual(ws.agents.map((a) => [a.template, a.template === 'director']))
  })
})
