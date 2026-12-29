import { describe, expect, it } from 'vitest'
import { cameBackWith, instructionsFor, turnMessage } from '../agent-runs.js'
import { BreakdownSchema } from '../../../../shared/workspace/breakdown.js'
import { newProjectWorkspace, workspaceReducer } from '../workspace-reducer.js'
import { plannedShots } from '../../../../shared/workspace/acting.js'
import { decodeText, paperName } from '../../script/papers.js'
import { WHITE_MODEL } from '../../../../shared/white-model.js'

const text = (key: string): string => key
const apply = (raw: object, ws = newProjectWorkspace('a story', text)): typeof ws =>
  workspaceReducer(ws, { type: 'applyBreakdown', breakdown: BreakdownSchema.parse(raw) })
const planned = {
  style: 'live action, muted greens',
  aspect: '9:16',
  music: 'one cello',
  scenes: [{ title: 'Letter', light: 'one warm lamp', music: 'silent' }],
}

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
  it('keeps what each character does and feels in each shot', () => {
    const ws = apply({
      scenes: [
        { title: 'Letter', shots: [{ title: 'Wide' }, { title: 'Hand', acting: [{ name: 'Mei', does: 'folds the cloth', feels: 'will not show it' }] }] },
      ],
    })
    expect(ws.scenes[0]!.acting).toEqual([{ shot: 2, name: 'Mei', does: 'folds the cloth', feels: 'will not show it' }])
  })
  it('tells a picture that is there in the words of the plan as it is now', () => {
    const bag = (description?: string): object => ({ ...planned, props: [{ name: 'Bag', ...(description ? { description } : {}) }] })
    const start = apply(bag('stays on his back'))
    const made = { ...start.assets[0]!, url: 'forelens-file://project/bag.png', source: 'generated' as const, step: 'ready' as const }
    const ws = { ...start, assets: [made, { ...made, id: 'own', label: 'Bag, the zip from near' }] }
    const labels = (w: typeof start): string[] => w.assets.map((a) => a.label)
    expect(labels(apply(bag('stands by the wall'), ws))).toEqual(['Bag: stands by the wall', 'Bag, the zip from near'])
    expect(labels(apply(bag(), ws))).toEqual(labels(ws))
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
      expect(told).toContain(`The project is called "${ws.project.title}"`)
      expect(told).toContain(WHITE_MODEL)
      expect(told).toContain('Style: live action, muted greens')
      expect(told).toContain('Picture shape: 9:16 (1080x1920)')
      expect(told).toContain('Light: one warm lamp')
    }
    const director = newProjectWorkspace('a story', text)
    expect(instructionsFor(director, director.agents.find((a) => a.template === 'director')!.id)).toContain('no agreed plan yet')
  })
  it('goes with every message to the director as the task table stands, and to nobody else', () => {
    const ws = workspaceReducer(newProjectWorkspace('a story', text), {
      type: 'setSteps',
      steps: [{ title: 'Pictures of Mei', who: 'Tony', state: 'awaiting_user' }],
    })
    const told = ws.agents.map((a) => {
      const said = workspaceReducer(ws, { type: 'send', agentId: a.id, text: 'go on', attachments: [] })
      return [a.template, turnMessage(said, [said.messages.at(-1)!.taskId!]).includes('- [awaiting_user] Pictures of Mei (Tony)')]
    })
    expect(told).toEqual(ws.agents.map((a) => [a.template, a.template === 'director']))
  })
  it('gives scenes played in one place the same place, also one that comes later', () => {
    const scene = (title: string, place: string) => ({ title, summary: '', place, shots: [] })
    const first = apply({ scenes: [scene('One', 'Shop'), scene('Two', 'Street'), scene('Three', 'Shop')] })
    const ids = (ws: typeof first) => ws.scenes.map((s) => s.set!.id)
    expect(ids(first)[0]).toBe(ids(first)[2])
    expect(ids(first)[0]).not.toBe(ids(first)[1])
    const later = apply({ scenes: [scene('One', 'Shop'), scene('Two', 'Street'), scene('Three', 'Shop'), scene('Four', 'Street')] }, first)
    expect(ids(later)).toEqual([...ids(first), ids(first)[1]])
  })
  it('keeps the original by its place in the project, also before there are scenes', () => {
    const start = newProjectWorkspace('a story', text)
    const ws = { ...start, project: { ...start.project, root: '/films/watch' } }
    const named = apply({ original: '/films/watch/assets/originals/Watch-0a1b2c3d.txt' }, ws)
    expect(named.project.original).toBe('assets/originals/Watch-0a1b2c3d.txt')
    expect(named.scenes).toBe(ws.scenes)
    expect(apply({ ...planned, original: '' }, named).project.original).toBe('assets/originals/Watch-0a1b2c3d.txt')
    expect(apply(planned, ws).project.original).toBeUndefined()
    expect(paperName(named.project.original!)).toBe('Watch')
  })
  it('reads the planned shots back, and a novel in the older Chinese encoding', () => {
    const { summary } = apply({ scenes: [{ title: 'Letter', summary: 'She waits.', shots: [{ title: 'Wide', description: 'the room' }, { title: 'Hand' }] }] })
      .scenes[0]!
    expect(plannedShots(summary)).toEqual({ about: 'She waits.', shots: ['Wide: the room', 'Hand'] })
    expect(decodeText(new Uint8Array([0xd6, 0xd0, 0xce, 0xc4]))).toBe('中文')
    expect(decodeText(new TextEncoder().encode('中文'))).toBe('中文')
  })
})

describe('what comes back while an agent is at work', () => {
  it('is read in one turn, each piece of work by itself', () => {
    const back = (ws: ReturnType<typeof apply>, jobId: string, brief: string, report: string): typeof ws =>
      workspaceReducer(ws, {
        type: 'backgroundDone',
        jobId,
        agentId: 'filming',
        title: jobId,
        report,
        state: 'done',
        reportTo: { agentId: 'director', brief, title: brief },
      })
    let ws = apply(planned)
    ws = back(ws, 'cup', 'pictures', 'The cup is made.')
    ws = back(ws, 'clip', 'clips', 'The clip is made.')
    ws = back(ws, 'lamp', 'pictures', 'The lamp is made.')
    const [cup, clip, lamp] = ws.tasks.filter((k) => k.assignedBy === 'background')
    expect(cameBackWith(ws, cup!)).toEqual([cup, lamp])
    expect(cameBackWith(ws, clip!)).toEqual([clip])
    const both = turnMessage(ws, [cup!.id, lamp!.id])
    expect(both.indexOf('The cup is made.')).toBeGreaterThan(0)
    expect(both.indexOf('The lamp is made.')).toBeGreaterThan(both.indexOf('The cup is made.'))
    expect(turnMessage(ws, [clip!.id])).not.toContain('=== 1 of')
    // Work somebody handed over is a turn of its own.
    const asked = { ...cup!, id: 'asked', assignedBy: 'director' }
    expect(cameBackWith({ tasks: [...ws.tasks, asked] }, asked)).toEqual([asked])
  })
})
