import { describe, expect, it } from 'vitest'
import { WorkspaceSchema, TASK_STATUSES, GENERATION_STATUSES } from '../../../../shared/workspace/records.js'
import { sampleWorkspace } from '../../sample/project.js'
import { newProjectWorkspace, workspaceReducer, annotationTarget, railOf, resultPage, boundName, sceneVersions, versionInUse, type Workspace } from '../workspace.js'

const text = (key: string): string => key
const sample = (): Workspace => sampleWorkspace(text)

describe('the sample project', () => {
  it('passes the workspace schema', () => {
    expect(() => WorkspaceSchema.parse(sample())).not.toThrow()
  })

  it('shows every task status and every generation status at least once', () => {
    const ws = sample()
    for (const status of TASK_STATUSES) expect(ws.tasks.some((t) => t.status === status), status).toBe(true)
    for (const status of GENERATION_STATUSES) expect(ws.generations.some((g) => g.status === status), status).toBe(true)
  })

  it('has three scenes in order and one director', () => {
    const ws = sample()
    expect(ws.scenes.map((s) => s.id)).toEqual(['receiving', 'reading', 'visitor'])
    expect(ws.agents.filter((a) => a.template === 'director')).toHaveLength(1)
  })

  it('gives every entity a single whole reference sheet, never one per angle', () => {
    const ws = sample()
    const sheets = ws.assets.filter((a) => a.kind === 'reference')
    const owners = sheets.map((a) => a.owner)
    expect(new Set(owners).size).toBe(owners.length)
  })
})

describe('a new project', () => {
  it('starts with only the director, no scenes, and the idea as the first message to the director', () => {
    const ws = newProjectWorkspace('A girl reads a letter that changes everything', text)
    expect(ws.scenes).toEqual([])
    expect(ws.agents.map((a) => a.template)).toEqual(['director'])
    expect(ws.messages).toHaveLength(1)
    expect(ws.messages[0]).toMatchObject({ agentId: ws.agents[0]!.id, from: 'user', text: 'A girl reads a letter that changes everything' })
    expect(ws.project.title).toBe('A girl rea…')
  })
})

describe('sending a message', () => {
  it('goes straight to an idle agent as a message and a queued task', () => {
    let ws = newProjectWorkspace('idea', text)
    const director = ws.agents[0]!.id
    ws = workspaceReducer(ws, { type: 'send', agentId: director, text: 'make it rain', attachments: [] })
    expect(ws.messages.at(-1)).toMatchObject({ from: 'user', text: 'make it rain' })
    expect(ws.tasks.at(-1)).toMatchObject({ agentId: director, source: 'message', status: 'queued', content: 'make it rain' })
    expect(ws.queue).toEqual([])
  })

  it('waits in the tray while the agent is working, and can be sent now, withdrawn or removed', () => {
    let ws = sample()
    const busy = ws.tasks.find((t) => t.status === 'in_progress')!.agentId
    ws = workspaceReducer(ws, { type: 'send', agentId: busy, text: 'first', attachments: [] })
    ws = workspaceReducer(ws, { type: 'send', agentId: busy, text: 'second', attachments: [] })
    expect(ws.queue.map((q) => q.text)).toEqual(['first', 'second'])
    const [first, second] = ws.queue
    ws = workspaceReducer(ws, { type: 'sendNow', queueId: first!.id })
    expect(ws.queue.map((q) => q.text)).toEqual(['second'])
    expect(ws.messages.at(-1)).toMatchObject({ text: 'first', insertedIntoTurn: true })
    const withdrawn = workspaceReducer(ws, { type: 'withdraw', queueId: second!.id })
    expect(withdrawn.queue).toEqual([])
    expect(withdrawn.draft).toEqual({ agentId: busy, text: 'second', attachments: [] })
    expect(workspaceReducer(ws, { type: 'removeQueued', queueId: second!.id }).queue).toEqual([])
  })

  it('names the files when only attachments are sent', () => {
    let ws = newProjectWorkspace('idea', text)
    const file = { id: 'f1', name: 'a.png', kind: 'image' as const, url: 'blob:x' }
    ws = workspaceReducer(ws, { type: 'send', agentId: ws.agents[0]!.id, text: '', attachments: [file] })
    expect(ws.messages.at(-1)!.text).toBe('chat.filesOnly')
  })
})

describe('agents', () => {
  it('adds a crew template only once per project', () => {
    let ws = sample()
    const before = ws.agents.length
    ws = workspaceReducer(ws, { type: 'addAgent', agent: { name: '', template: 'writer', description: 'x', avatar: { kind: 'color', value: 'blue' } } })
    expect(ws.agents).toHaveLength(before)
    expect(ws.problem).toBe('agent.templateTaken')
  })

  it('binds one entity to one agent only', () => {
    let ws = sample()
    const lin = ws.agents.find((a) => a.boundEntityId === 'lin')!
    ws = workspaceReducer(ws, { type: 'addAgent', agent: { name: 'Lin 2', template: 'actor', boundEntityId: 'lin', description: 'x', avatar: { kind: 'color', value: 'pink' } } })
    expect(ws.agents.filter((a) => a.boundEntityId === 'lin')).toEqual([lin])
    expect(ws.problem).toBe('agent.entityTaken')
  })

  it('names an unnamed agent after its template and never removes the director', () => {
    let ws = sample()
    ws = workspaceReducer(ws, { type: 'addAgent', agent: { name: '', template: 'general', description: 'x', avatar: { kind: 'color', value: 'green' } } })
    expect(ws.agents.at(-1)!.name).toBe('template.general')
    const director = ws.agents.find((a) => a.template === 'director')!
    ws = workspaceReducer(ws, { type: 'removeAgent', agentId: director.id })
    expect(ws.agents).toContain(director)
  })

  it('lists the crew first and then only the entities of the current scene', () => {
    const ws = sample()
    const rail = (sceneId: string): string[] => railOf(workspaceReducer(ws, { type: 'openScene', sceneId })).map((a) => a.id)
    const reading = rail('reading')
    const receiving = rail('receiving')
    // The receiving scene is shot on cam-a, cam-d and cam-e only.
    expect(reading).toContain('cam-b')
    expect(receiving).not.toContain('cam-b')
    expect(receiving).not.toContain('cam-f')
    const crew = ws.agents.filter((a) => a.boundEntityId === undefined).map((a) => a.id)
    expect(reading.slice(0, crew.length)).toEqual(crew)
  })
})

describe('annotations', () => {
  it('goes to the first agent named with @, else to the agent bound to the picked entity, else to the location agent', () => {
    const ws = sample()
    const lin = ws.agents.find((a) => a.boundEntityId === 'lin')!
    const location = ws.agents.find((a) => a.template === 'location')!
    const director = ws.agents.find((a) => a.template === 'director')!
    expect(annotationTarget(ws, { kind: 'picture', look: 'preview', entityId: 'lin' }, 'too fast')).toBe(lin.id)
    expect(annotationTarget(ws, { kind: 'picture', look: 'preview', entityId: null }, 'too dark')).toBe(location.id)
    expect(annotationTarget(ws, { kind: 'picture', look: 'final', entityId: 'lin' }, 'odd')).toBe(director.id)
    expect(annotationTarget(ws, { kind: 'picture', look: 'preview', entityId: 'lin' }, `@${director.name} look`)).toBe(director.id)
  })

  it('creates the annotation, its task and a message to the chosen agent', () => {
    let ws = sample()
    const before = { a: ws.annotations.length, t: ws.tasks.length }
    ws = workspaceReducer(ws, { type: 'annotate', on: { kind: 'picture', look: 'preview', entityId: 'letter', sceneId: 'reading', frame: 48, x: 0.5, y: 0.5 }, text: 'fold it twice', attachments: [] })
    expect(ws.annotations).toHaveLength(before.a + 1)
    expect(ws.tasks).toHaveLength(before.t + 1)
    expect(ws.tasks.at(-1)).toMatchObject({ source: 'annotation', annotationId: ws.annotations.at(-1)!.id })
    expect(ws.ui.selectedAgentId).toBe(ws.tasks.at(-1)!.agentId)
    expect(ws.ui.agentTab).toBe('chat')
  })
})

describe('edit versions', () => {
  it('switches the version shown and sets the final cut', () => {
    let ws = sample()
    const scene = ws.scenes.find((s) => s.files && s.files.scene.editVersions.length > 1)!
    const other = scene.files!.scene.editVersions.find((v) => v.id !== scene.files!.scene.finalCutId)!
    ws = workspaceReducer(ws, { type: 'showCut', sceneId: scene.id, cutId: other.id })
    expect(ws.ui.cutBySceneId[scene.id]).toBe(other.id)
    ws = workspaceReducer(ws, { type: 'setFinalCut', sceneId: scene.id, cutId: other.id })
    expect(ws.scenes.find((s) => s.id === scene.id)!.files!.scene.finalCutId).toBe(other.id)
  })
})

describe('notifications', () => {
  it('collects delivered notifications and clears them when the director chat is opened', () => {
    let ws = sample()
    const director = ws.agents.find((a) => a.template === 'director')!
    ws = workspaceReducer(ws, { type: 'deliverNotification', notification: { id: 'n9', text: 'done', target: { kind: 'agent', agentId: director.id } } })
    expect(ws.notifications.at(-1)!.id).toBe('n9')
    ws = workspaceReducer(ws, { type: 'selectAgent', agentId: director.id, tab: 'chat' })
    expect(ws.notifications).toEqual([])
  })
})

describe('project settings', () => {
  it('keeps direct generation off by default and stores the trial allowance', () => {
    let ws = sample()
    expect(ws.project.settings.directGeneration).toBe(false)
    ws = workspaceReducer(ws, { type: 'projectSettings', settings: { directGeneration: true, trialAllowanceUsd: 3 } })
    expect(ws.project.settings).toEqual({ directGeneration: true, trialAllowanceUsd: 3 })
  })

  it('turns a trial asset into a final one', () => {
    let ws = sample()
    const trial = ws.assets.find((a) => a.trial)!
    ws = workspaceReducer(ws, { type: 'keepTrial', assetId: trial.id })
    expect(ws.assets.find((a) => a.id === trial.id)!.trial).toBe(false)
  })
})

describe('confirming a generation', () => {
  it('adds the next version as generating, gives the AIGC agent the task and counts trial and delivery apart', () => {
    let ws = sample()
    const before = ws.generations.filter((g) => g.target.kind === 'scene' && g.target.sceneId === 'receiving').length
    ws = workspaceReducer(ws, { type: 'confirmGeneration', target: { kind: 'scene', sceneId: 'receiving' }, mode: 'trial', costUsd: 0.3 })
    const mine = ws.generations.filter((g) => g.target.kind === 'scene' && g.target.sceneId === 'receiving')
    expect(mine).toHaveLength(before + 1)
    expect(mine.at(-1)).toMatchObject({ status: 'generating', mode: 'trial', version: before + 1, videoUrl: null })
    expect(ws.tasks.at(-1)).toMatchObject({ agentId: 'aigc', source: 'delegation', status: 'queued' })
    expect(ws.spentUsd.trial).toBeCloseTo(0.6)
    expect(ws.ui.look).toBe('final')
  })
})

describe('confirming the missing reference sheets', () => {
  it('starts every sheet waiting for confirmation and leaves the others as they are', () => {
    let ws = sample()
    const waiting = ws.assets.filter((a) => a.step === 'awaiting_confirm').map((a) => a.id)
    const others = ws.assets.filter((a) => a.step !== 'awaiting_confirm')
    ws = workspaceReducer(ws, { type: 'confirmReferences', costUsd: 0.08 })
    for (const id of waiting) expect(ws.assets.find((a) => a.id === id)!.step).toBe('generating')
    for (const a of others) expect(ws.assets.find((x) => x.id === a.id)!.step).toBe(a.step)
    expect(ws.spentUsd.delivery).toBeCloseTo(4.58)
  })
})

describe('what Take a look opens and what a binding is called', () => {
  it("opens the page a task produced, not the agent's latest page", () => {
    const ws = sample()
    const looks = ws.tasks.find((k) => k.id === 'k8')!
    expect(ws.pages.filter((p) => p.agentId === looks.agentId).length).toBeGreaterThan(1)
    expect(resultPage(ws, looks)?.id).toBe('looks')
  })

  it('has no page for a task that produced none', () => {
    const ws = sample()
    expect(resultPage(ws, ws.tasks.find((k) => k.id === 'k6')!)).toBeNull()
  })

  it('names a bound entity by its name and a bound set by its location agent', () => {
    const ws = sample()
    expect(boundName(ws, 'lin')).toBe('sample.entity.lin')
    expect(boundName(ws, 'living-room')).toBe('sample.agent.room')
  })
})

describe('which finished version a scene uses', () => {
  it('lists the versions with a video, newest first', () => {
    expect(sceneVersions(sample(), 'receiving').map((g) => g.version)).toEqual([2, 1])
    expect(sceneVersions(sample(), 'visitor')).toEqual([])
  })

  it('uses the newest ready version over a newer stale one', () => {
    expect(versionInUse(sample(), 'receiving')?.version).toBe(1)
  })

  it('falls back to the newest version when none is ready, and to none without a video', () => {
    const ws = sample()
    const reading = { ...ws, generations: ws.generations.map((g) => (g.target.kind === 'scene' && g.target.sceneId === 'reading' ? { ...g, status: 'stale' as const } : g)) }
    expect(versionInUse(reading, 'reading')?.version).toBe(2)
    expect(versionInUse(ws, 'visitor')).toBeNull()
  })
})
