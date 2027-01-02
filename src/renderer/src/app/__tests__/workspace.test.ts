import { describe, expect, it, vi } from 'vitest'
import { StepSchema, WorkspaceSchema, TASK_STATUSES, GENERATION_STATUSES } from '../../../../shared/workspace/records.js'
import { sampleWorkspace } from '../../sample/project.js'
import type { PhysicsProblem } from '../../../../shared/physics.js'
import { REAL_WORLD } from '../../../../shared/world.js'
import { openProblems, physicsEntries, physicsMarks } from '../physics-marks.js'
import { ASSET_STEPS } from '../../../../shared/workspace/records.js'
import { newProjectWorkspace, workspaceReducer } from '../workspace-reducer.js'
import {
  annotationTarget,
  resultPage,
  nameOf,
  sceneVersions,
  versionInUse,
  activeJob,
  nextVersion,
  isOpen,
  isAsking,
  handedOut,
  workBounds,
  sceneJob,
  pinOf,
  shownCutId,
  shownFor,
  type Workspace,
} from '../workspace.js'
import { isAway, shownNames, railOf, firstGraphemes, avatarColor, avatarLetter, byTemplate } from '../crew.js'
import { nextOf, turnMessage } from '../agent-runs.js'

const text = (key: string): string => key
const sample = (): Workspace => sampleWorkspace(text)

describe('the sample project', () => {
  it('passes the workspace schema', () => {
    expect(() => WorkspaceSchema.parse(sample())).not.toThrow()
  })

  it('asks nobody for a yes to pictures and clips a project from before still waits for', () => {
    const state = (files?: string[]): string => StepSchema.parse({ title: 'Script', state: 'awaiting_user', ...(files ? { files } : {}) }).state
    expect(state(['renders/one/cut-white-1.mp4'])).toBe('in_progress')
    expect(state()).toBe('awaiting_user')
    expect(state(['script.md'])).toBe('awaiting_user')
  })

  it('takes a row through its check, and puts what is to be made again before what is not done yet', () => {
    const row = (title: string, state: 'todo' | 'done' | 'checking', remakes?: string) => ({ title, state, ...(remakes ? { remakes } : {}) })
    let ws = workspaceReducer(sample(), { type: 'setSteps', steps: [row('Door', 'checking'), row('Bell', 'checking'), row('Film', 'todo')] })
    ws = workspaceReducer(ws, { type: 'stepChecked', title: 'Door', holds: true })
    ws = workspaceReducer(ws, { type: 'stepChecked', title: 'Bell', holds: false })
    expect(ws.steps).toEqual([{ title: 'Door', state: 'done', checked: true }, { title: 'Bell', state: 'in_progress' }, row('Film', 'todo')])
    const again = [row('Riding off again', 'todo', 'generated/old.mp4')]
    const change = { type: 'outOfDate' as const, files: ['generated/old.mp4'], is: true, rows: again } satisfies Parameters<typeof workspaceReducer>[1]
    ws = workspaceReducer(workspaceReducer(ws, change), change)
    expect(ws.steps.map((s) => s.title)).toEqual(['Door', 'Riding off again', 'Bell', 'Film'])
    ws = workspaceReducer(ws, { ...change, is: false, rows: [] })
    expect(ws.steps[1]!.state).toBe('done')
  })

  it('shows every task status and every generation status at least once', () => {
    const ws = sample()
    for (const status of TASK_STATUSES)
      expect(
        ws.tasks.some((t) => t.status === status),
        status,
      ).toBe(true)
    for (const status of GENERATION_STATUSES)
      expect(
        ws.generations.some((g) => g.status === status),
        status,
      ).toBe(true)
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
  it('starts with the director, one filming agent and one audiovisual agent, no scenes, and the idea as the first message to the director', () => {
    const ws = newProjectWorkspace('A girl reads a letter that changes everything', text)
    expect(ws.scenes).toEqual([])
    expect(ws.agents.map((a) => a.template)).toEqual(['director', 'filming', 'audiovisual'])
    expect(ws.messages).toHaveLength(1)
    expect(ws.messages[0]).toMatchObject({ agentId: ws.agents[0]!.id, from: 'user', text: 'A girl reads a letter that changes everything' })
    expect(ws.project.title).toBe('A girl rea…')
  })

  it('hands the attached files to the director and puts them in the asset library', () => {
    const script = { id: 'f1', name: 'letter-script.docx', kind: 'file' as const, url: '' }
    const lead = { id: 'f2', name: 'lin.png', kind: 'image' as const, url: 'blob:lin' }
    const ws = newProjectWorkspace('@letter-script.docx is the script, @lin.png plays the lead', text, [script, lead])
    expect(ws.messages[0]!.attachments.map((a) => a.name)).toEqual(['letter-script.docx', 'lin.png'])
    expect(ws.assets.map((a) => a.label)).toEqual(['letter-script.docx', 'lin.png'])
  })

  it('takes its title from the first file when nothing is written', () => {
    const ws = newProjectWorkspace('', text, [{ id: 'f1', name: 'rooftop.pdf', kind: 'file', url: '' }])
    expect(ws.project.title).toBe('rooftop')
    expect(ws.messages[0]!.attachments).toHaveLength(1)
  })

  it('queues the first message as a task for the director, which a reply and a status then finish', () => {
    let ws = newProjectWorkspace('A letter arrives', text)
    const task = ws.tasks[0]!
    expect(task).toMatchObject({ agentId: 'director', status: 'queued', content: 'A letter arrives' })
    ws = workspaceReducer(ws, { type: 'agentReply', agentId: 'director', taskId: task.id, text: 'Got it, reading now.' })
    ws = workspaceReducer(ws, { type: 'taskStatus', taskId: task.id, status: 'done' })
    expect(ws.messages.at(-1)).toMatchObject({ from: 'director', text: 'Got it, reading now.', taskId: task.id })
    expect(ws.tasks[0]!.status).toBe('done')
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

  it('waits in the tray while the agent is working, goes out when the turn ends however it ends, and can be removed', () => {
    let ws = sample()
    const busy = ws.tasks.find((t) => t.status === 'in_progress')!.agentId
    ws = workspaceReducer(ws, { type: 'send', agentId: busy, text: 'first', attachments: [] })
    ws = workspaceReducer(ws, { type: 'send', agentId: busy, text: 'second', attachments: [] })
    expect(ws.queue.map((q) => q.text)).toEqual(['first', 'second'])
    const [first, second] = ws.queue
    expect(workspaceReducer(ws, { type: 'removeQueued', queueId: second!.id }).queue).toEqual([first])
    for (const k of ws.tasks.filter((t) => t.agentId === busy && t.status === 'in_progress'))
      ws = workspaceReducer(ws, { type: 'taskStatus', taskId: k.id, status: 'failed' })
    expect(ws.queue.map((q) => q.text)).toEqual(['second'])
    expect(ws.messages.at(-1)).toMatchObject({ text: 'first' })
  })

  it('goes into the turn of the agent at work, and gets a turn of its own when that one ends before it was read', () => {
    let ws = sample()
    const turn = ws.tasks.find((t) => t.status === 'in_progress')!
    ws = workspaceReducer(ws, { type: 'send', agentId: turn.agentId, text: 'first', attachments: [] })
    const { id } = ws.queue[0]!
    ws = workspaceReducer(ws, { type: 'sayNow', queueId: id, taskId: turn.id })
    expect(ws.queue).toEqual([])
    expect(ws.messages.at(-1)).toMatchObject({ id, from: 'user', text: 'first', taskId: turn.id, unread: true })
    expect(workspaceReducer(ws, { type: 'messageRead', messageId: id }).messages.at(-1)).not.toHaveProperty('unread')
    ws = workspaceReducer(ws, { type: 'sayAgain', messageId: id })
    expect(ws.tasks.at(-1)).toMatchObject({ agentId: turn.agentId, status: 'queued', content: 'first' })
    expect(ws.messages.find((m) => m.id === id)).not.toHaveProperty('unread')
    expect(ws.messages.filter((m) => m.text === 'first').map((m) => m.taskId)).toEqual([ws.tasks.at(-1)!.id])
  })

  it('names the files when only attachments are sent', () => {
    let ws = newProjectWorkspace('idea', text)
    const file = { id: 'f1', name: 'a.png', kind: 'image' as const, url: 'blob:x' }
    ws = workspaceReducer(ws, { type: 'send', agentId: ws.agents[0]!.id, text: '', attachments: [file] })
    expect(ws.messages.at(-1)!.text).toBe('chat.filesOnly')
  })
})

describe('agents', () => {
  it('adds another agent of a kind that is there', () => {
    let ws = sample()
    const before = ws.agents.length
    ws = workspaceReducer(ws, { type: 'addAgent', agent: { name: 'Tony', template: 'filming', description: 'x', avatar: { kind: 'color', value: 'blue' } } })
    expect(ws.agents).toHaveLength(before + 1)
  })

  it('takes no more than 20 filming agents', () => {
    let ws = sample()
    for (let i = 0; i < 25; i++)
      ws = workspaceReducer(ws, { type: 'addAgent', agent: { name: `F${i}`, template: 'filming', description: 'x', avatar: { kind: 'color', value: 'pink' } } })
    expect(ws.agents.filter((a) => a.template === 'filming')).toHaveLength(20)
    expect(ws.problem).toBe('agent.tooManyFilming')
  })

  it('binds one entity to one agent only', () => {
    let ws = sample()
    const lin = ws.agents.find((a) => a.boundEntityId === 'lin')!
    ws = workspaceReducer(ws, {
      type: 'addAgent',
      agent: { name: 'Lin 2', template: 'actor', boundEntityId: 'lin', description: 'x', avatar: { kind: 'color', value: 'pink' } },
    })
    expect(ws.agents.filter((a) => a.boundEntityId === 'lin')).toEqual([lin])
    expect(ws.problem).toBe('agent.entityTaken')
  })

  it('names an unnamed agent after its template and never removes the director', () => {
    let ws = sample()
    ws = workspaceReducer(ws, { type: 'addAgent', agent: { name: '', template: 'general', description: 'x', avatar: { kind: 'color', value: 'green' } } })
    expect(ws.agents.at(-1)!.name).toBe('template.general')
    const director = byTemplate(ws, 'director')!
    ws = workspaceReducer(ws, { type: 'removeAgent', agentId: director.id })
    expect(ws.agents).toContain(director)
  })

  it("keeps the free view on a scene change but drops a note's pose that was not used yet", () => {
    let ws = workspaceReducer(sample(), { type: 'setUi', ui: { preview: { kind: 'free', pose: { position: [1, 2, 3], target: [0, 0, 0] } } } })
    ws = workspaceReducer(ws, { type: 'openScene', sceneId: 'receiving' })
    expect(ws.ui.preview).toEqual({ kind: 'free' })
  })

  it('lists the crew first and then every actor, and tells who is not in the open scene', () => {
    const base = sample()
    const actors = ['lin', 'someone'].map((name) => ({ ...base.agents[0]!, id: `actor-${name}`, template: 'actor' as const, boundEntityId: name }))
    const ws = workspaceReducer(
      { ...base, agents: [...actors, ...base.agents.filter((a) => a.boundEntityId === undefined)] },
      { type: 'openScene', sceneId: 'reading' },
    )
    expect(railOf(ws).slice(-2)).toEqual(actors)
    expect(actors.map((a) => isAway(ws, a))).toEqual([false, true])
    expect(isAway(ws, railOf(ws)[0]!)).toBe(false)
    // One that plays no character yet is an actor all the same.
    const unbound = { ...base.agents[0]!, id: 'actor-new', template: 'actor' as const }
    expect(railOf({ ...ws, agents: [unbound, ...ws.agents] }).slice(-3)).toEqual([unbound, ...actors])
  })
})

describe('the time of a message', () => {
  it('is, of a reply, when its last word was written', () => {
    vi.useFakeTimers({ now: new Date('2026-01-01T10:00:00Z') })
    const write = (ws: Workspace, text: string): Workspace => workspaceReducer(ws, { type: 'agentStream', id: 'reply', agentId: 'director', taskId: 'x', text })
    const begun = write(sample(), '')
    vi.setSystemTime(new Date('2026-01-01T10:05:00Z'))
    expect(write(begun, 'Done.').messages.at(-1)).toMatchObject({ text: 'Done.', at: '2026-01-01T10:05:00.000Z' })
    vi.useRealTimers()
  })
})

describe('the bounds of a piece of work in a chat', () => {
  type Action = Parameters<typeof workspaceReducer>[1]
  const run = () => {
    vi.useFakeTimers({ now: new Date('2026-01-01T10:00:00Z') })
    const base = sample()
    let ws: Workspace = { ...base, messages: [], tasks: [], steps: [], queue: [] }
    const [director, filming] = [byTemplate(ws, 'director')!, byTemplate(ws, 'filming')!]
    const act = (action: Action): void => {
      vi.advanceTimersByTime(1000)
      ws = workspaceReducer(ws, action)
    }
    let replies = 0
    // An agent's whole turn on its oldest open task.
    const turn = (agentId: string, text: string, during: Action[] = []): void => {
      const taskId = ws.tasks.find((k) => k.agentId === agentId && k.status === 'queued')!.id
      act({ type: 'taskStatus', taskId, status: 'in_progress' })
      during.forEach(act)
      act({ type: 'agentStream', id: `reply-${++replies}`, agentId, taskId, text })
      act({ type: 'taskStatus', taskId, status: 'done' })
    }
    const say = (agentId: string, words: string): void => act({ type: 'send', agentId, text: words, attachments: [] })
    const done = (agentId: string): string[] =>
      [...workBounds(ws, agentId)].flatMap(([id, bound]) => (bound === 'done' ? [ws.messages.find((m) => m.id === id)!.text] : []))
    return { act, turn, say, done, director, filming, ws: () => ws }
  }

  it('ends with the reply after the last background job, also when the user spoke in between', () => {
    const { act, turn, say, done, filming } = run()
    say(filming.id, 'Make it')
    turn(filming.id, 'Started', [{ type: 'backgroundStarted', jobId: 'j', agentId: filming.id, title: 'Picture' }])
    expect(done(filming.id)).toEqual([])
    say(filming.id, 'How is it going?')
    turn(filming.id, 'Still working')
    expect(done(filming.id)).toEqual([])
    act({ type: 'backgroundDone', jobId: 'j', agentId: filming.id, title: 'Picture', report: 'Ready', state: 'done' })
    expect(done(filming.id)).toEqual([])
    turn(filming.id, 'It is right')
    expect(done(filming.id)).toEqual(['It is right'])
    say(filming.id, 'Another')
    expect(done(filming.id)).toEqual(['It is right'])
    turn(filming.id, 'There')
    expect(done(filming.id)).toEqual(['It is right', 'There'])
    vi.useRealTimers()
  })

  it('only says in the chat that a tool ended, and gives its agent what the tool answered', () => {
    const { act, filming, ws } = run()
    act({ type: 'backgroundDone', jobId: 'table', agentId: filming.id, title: 'Task check', report: 'Row 2 is open again', state: 'done', forAgent: true })
    const shown = ws().messages.at(-1)!
    expect(shown).toMatchObject({ text: '', note: 'agent.backgroundDone' })
    expect(turnMessage(ws(), [shown.taskId!])).toContain('Row 2 is open again')
    vi.useRealTimers()
  })

  it('reads what the user said before what came back earlier, and knows that and why its last turn was stopped', () => {
    const { act, say, filming, ws } = run()
    say(filming.id, 'Shoot scene 2')
    const first = ws().tasks.at(-1)!.id
    act({ type: 'taskStatus', taskId: first, status: 'in_progress' })
    act({ type: 'backgroundDone', jobId: 'j', agentId: filming.id, title: 'Picture', report: 'Ready', state: 'done' })
    act({ type: 'taskStatus', taskId: first, status: 'stopped', result: 'The director stopped this turn: the shots change' })
    say(filming.id, 'Not before the new shots')
    const waiting = ws().tasks.filter((k) => k.agentId === filming.id && k.status === 'queued' && k.updatedAt !== '')
    const next = nextOf(waiting.slice(-2))!
    expect(next.content).toBe('Not before the new shots')
    expect(turnMessage(ws(), [next.id])).toMatch(/stopped.*the shots change.*Shoot scene 2[^]*Not before the new shots/)
    act({ type: 'taskStatus', taskId: next.id, status: 'done' })
    expect(turnMessage(ws(), [nextOf(waiting.slice(-2, -1))!.id])).not.toContain('was stopped')
    vi.useRealTimers()
  })

  it('leaves what an actor says about themself in their chat, with no turn after it', () => {
    const { act, filming, ws } = run()
    act({ type: 'backgroundStarted', jobId: 'own', agentId: filming.id, title: 'Looking at myself' })
    const before = ws().tasks.length
    act({ type: 'backgroundDone', jobId: 'own', agentId: filming.id, title: 'Looking at myself', report: 'My hair is too long', state: 'said' })
    expect(ws().tasks).toHaveLength(before)
    expect(ws().messages.at(-1)).toMatchObject({ from: filming.id, text: 'My hair is too long' })
    expect(ws().messages.some((m) => m.job)).toBe(false)
    vi.useRealTimers()
  })

  it('ends for who handed work out once it is back and checked', () => {
    const { act, turn, say, done, director, filming, ws } = run()
    say(director.id, 'Scene 1')
    turn(director.id, 'Handed out')
    act({ type: 'assign', from: director.id, agentName: filming.name, title: 'Scene 1', content: 'Build it' })
    expect(done(director.id)).toEqual([])
    turn(filming.id, 'Built')
    expect(done(filming.id)).toEqual(['Built'])
    act({ type: 'reportBack', from: filming.id, to: ws().tasks.find((k) => k.agentId === filming.id)!.reportTo!, text: 'Built' })
    turn(director.id, 'All good')
    expect(done(director.id)).toEqual(['All good'])
    // What was handed over is where the work begins; the report is on the way.
    expect([...workBounds(ws(), director.id).values()]).toEqual(['asked', 'done'])
    expect([...workBounds(ws(), filming.id).values()]).toEqual(['asked', 'done'])
    vi.useRealTimers()
  })
})

describe('what an agent passes on to the director', () => {
  it("is the director's from then on, and does not come back to be checked", () => {
    const ws = sample()
    const director = byTemplate(ws, 'director')!
    const filming = byTemplate(ws, 'filming')!
    const passed = workspaceReducer(ws, {
      type: 'assign',
      from: filming.id,
      agentName: director.name,
      title: 'A new scene',
      content: 'Add a scene after the second',
    })
    expect(passed.tasks.at(-1)).toMatchObject({ agentId: director.id, assignedBy: filming.id, status: 'queued' })
    expect(passed.tasks.at(-1)!.reportTo).toBeUndefined()
    expect(handedOut(passed, filming.id)).toEqual(handedOut(ws, filming.id))
    const handed = workspaceReducer(ws, { type: 'assign', from: director.id, agentName: filming.name, title: 'Scene 1', content: 'Build it' })
    expect(handed.tasks.at(-1)!.reportTo?.agentId).toBe(director.id)
  })

  it('and a note goes to the agent picked for it, whoever its words name', () => {
    const ws = sample()
    const filming = byTemplate(ws, 'filming')!
    const next = workspaceReducer(ws, {
      type: 'annotate',
      to: filming.id,
      on: { kind: 'timeline', sceneId: 'reading', row: 'cut', startFrame: 0, endFrame: 48, frame: 20 },
      text: 'Darker',
      attachments: [],
    })
    expect(next.tasks.at(-1)!.agentId).toBe(filming.id)
  })
})

describe('annotations', () => {
  it('goes to the first agent named with @, else to the director', () => {
    const ws = sample()
    const director = byTemplate(ws, 'director')!
    const filming = byTemplate(ws, 'filming')!
    expect(annotationTarget(ws, { kind: 'picture', look: 'preview', entityId: 'lin' }, 'too fast')).toBe(director.id)
    expect(annotationTarget(ws, { kind: 'picture', look: 'preview', entityId: null }, `@${filming.name} too dark`)).toBe(filming.id)
    const picture = { id: 'f1', name: `${filming.name}.png`, kind: 'image' as const, url: '' }
    expect(annotationTarget(ws, { kind: 'picture', look: 'preview', entityId: null }, `@${picture.name} too dark`, [picture])).toBe(director.id)
  })

  it('creates the annotation, its task and a message to the chosen agent', () => {
    let ws = sample()
    const before = { a: ws.annotations.length, t: ws.tasks.length }
    ws = workspaceReducer(ws, {
      type: 'annotate',
      on: { kind: 'picture', look: 'preview', entityId: 'letter', sceneId: 'reading', frame: 48, x: 0.5, y: 0.5 },
      text: 'fold it twice',
      attachments: [],
    })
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
    const director = byTemplate(ws, 'director')!
    ws = workspaceReducer(ws, { type: 'deliverNotification', notification: { id: 'n9', text: 'done', target: { kind: 'agent', agentId: director.id } } })
    expect(ws.notifications.at(-1)!.id).toBe('n9')
    ws = workspaceReducer(ws, { type: 'selectAgent', agentId: director.id, tab: 'chat' })
    expect(ws.notifications).toEqual([])
  })
})

describe('asking for a version of a scene', () => {
  it("is the director's to see to, who is told which version it is", () => {
    const ws = workspaceReducer(sample(), { type: 'generateScene', sceneId: 'receiving' })
    const director = ws.agents.find((a) => a.template === 'director')!.id
    expect(ws.generations).toEqual(sample().generations)
    expect(ws.tasks.at(-1)).toMatchObject({ agentId: director, status: 'queued' })
    expect(ws.messages.at(-1)).toMatchObject({ agentId: director, from: 'user', taskId: ws.tasks.at(-1)!.id })
    expect(ws.ui).toMatchObject({ selectedAgentId: director, agentTab: 'chat' })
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
    expect(
      resultPage(
        ws,
        ws.tasks.find((k) => k.id === 'k6')!,
      ),
    ).toBeNull()
  })

  it('names an entity by its name, a set by the name stored with its scenes, and an agent by its name', () => {
    const ws = sample()
    expect(nameOf(ws, 'lin')).toBe('sample.entity.lin')
    expect(nameOf(ws, 'living-room')).toBe('sample.set.livingRoom')
    expect(nameOf(ws, 'filming')).toBe('template.filming')
    expect(nameOf(ws, 'nobody')).toBe('nobody')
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

  it('falls back to the newest delivery when none is ready, and to none without a video', () => {
    const ws = sample()
    expect(versionInUse(ws, 'reading')).toMatchObject({ version: 2, status: 'stale', mode: 'delivery' })
    expect(versionInUse(ws, 'visitor')).toBeNull()
  })

  it('never uses a trial version, which stays out of the film', () => {
    const ws = sample()
    expect(sceneVersions(ws, 'reading').some((g) => g.mode === 'trial')).toBe(true)
    const onlyTrial = {
      ...ws,
      generations: ws.generations.filter((g) => !(g.target.kind === 'scene' && g.target.sceneId === 'reading' && g.mode === 'delivery')),
    }
    expect(versionInUse(onlyTrial, 'reading')).toBeNull()
  })
})

describe('generation jobs and versions', () => {
  it('finds the job still running for a target, counting the director check', () => {
    const ws = sample()
    expect(activeJob(ws, { kind: 'scene', sceneId: 'reading' })?.status).toBe('generating')
    expect(activeJob(ws, { kind: 'scene', sceneId: 'receiving' })).toBeNull()
    expect(activeJob(ws, { kind: 'music' })?.status).toBe('verifying')
  })

  it('numbers the next version after the highest one', () => {
    expect(nextVersion(sample(), { kind: 'scene', sceneId: 'receiving' })).toBe(3)
  })
  it('knows a version an agent has in the works by its job, and a picture for the scene is none', () => {
    const started = (made: { scene?: string; scenes: string[] }): Workspace =>
      workspaceReducer(sample(), { type: 'backgroundStarted', jobId: 'j', agentId: 'filming', title: 'x', for: made })
    expect(sceneJob(started({ scene: 'receiving', scenes: ['receiving'] }), 'receiving')).toEqual({ version: 3, verifying: false })
    expect(sceneJob(started({ scenes: ['receiving'] }), 'receiving')).toBeNull()
  })
})

describe('the sample shows every state', () => {
  it('shows every asset step, with the step visible on a still-needed asset', () => {
    const ws = sample()
    for (const step of ASSET_STEPS)
      expect(
        ws.assets.some((a) => a.step === step),
        step,
      ).toBe(true)
    for (const a of ws.assets) if (a.step !== 'ready') expect(a.source, a.id).toBe('needed')
  })

  it('has a scene with no finished version, a scene whose version in use is out of date, and a trial version', () => {
    const ws = sample()
    expect(ws.scenes.some((s) => ws.generations.every((g) => g.target.kind !== 'scene' || g.target.sceneId !== s.id))).toBe(true)
    expect(ws.scenes.some((s) => versionInUse(ws, s.id)?.status === 'stale')).toBe(true)
    expect(ws.generations.some((g) => g.mode === 'trial')).toBe(true)
  })

  it('has annotations on an image and on a page', () => {
    const kinds = sample().annotations.map((a) => a.on.kind)
    expect(kinds).toContain('image')
    expect(kinds).toContain('page')
  })
})

describe('open tasks', () => {
  it('counts a task as open until it is done, failed, undone or stopped', () => {
    const task = sample().tasks[0]!
    const open = Object.fromEntries(TASK_STATUSES.map((status) => [status, isOpen({ ...task, status })]))
    expect(open).toEqual({
      queued: true,
      awaiting_user: true,
      in_progress: true,
      verifying: true,
      delegated: true,
      done: false,
      failed: false,
      undone: false,
      stopped: false,
    })
  })
})

describe('who an annotation goes to', () => {
  it('matches a whole name with spaces after @', () => {
    let ws = sample()
    ws = workspaceReducer(ws, { type: 'addAgent', agent: { name: 'Art Lead', template: 'general', description: '', avatar: { kind: 'color', value: 'pink' } } })
    const lead = ws.agents.at(-1)!
    expect(annotationTarget(ws, { kind: 'picture', look: 'preview', entityId: 'lin' }, '@Art Lead softer')).toBe(lead.id)
  })

  it('sends a timeline block, the script, a page and an image to the director when nobody is named', () => {
    const ws = sample()
    const director = byTemplate(ws, 'director')!.id
    expect(annotationTarget(ws, { kind: 'timeline', sceneId: 'reading', row: 'cut', startFrame: 0, endFrame: 24 }, 'x')).toBe(director)
    expect(annotationTarget(ws, { kind: 'script', quote: 'q' }, 'x')).toBe(director)
    expect(annotationTarget(ws, { kind: 'page', pageId: 'board', x: 0, y: 0, elementText: '' }, 'x')).toBe(director)
    expect(annotationTarget(ws, { kind: 'image', assetId: 'ref-lin', x: 0, y: 0 }, 'x')).toBe(director)
  })
})

describe('pins and avatars', () => {
  it('have the number of the note, counted over the project, and show when it is done', () => {
    const ws = sample()
    expect(
      pinOf(
        ws,
        ws.annotations.find((a) => a.id === 'p1')!,
      ),
    ).toMatchObject({ number: 1, done: true })
    expect(
      pinOf(
        ws,
        ws.annotations.find((a) => a.id === 'p2')!,
      ),
    ).toMatchObject({ number: 2, done: false })
  })

  it('colour an emoji avatar by its colour and an image avatar blue', () => {
    const base = sample().agents[0]!
    expect(avatarColor({ ...base, avatar: { kind: 'color', value: 'teal' } })).toBe('teal')
    expect(avatarColor({ ...base, avatar: { kind: 'emoji', value: '🙂', color: 'orange' } })).toBe('orange')
    expect(avatarColor({ ...base, avatar: { kind: 'image', url: 'blob:x' } })).toBeUndefined()
  })

  it('letter a name by its first character as the user sees it', () => {
    const base = sample().agents[0]!
    expect(avatarLetter({ ...base, name: '👍🏽 Bob' })).toBe('👍🏽')
    expect(avatarLetter({ ...base, name: '' })).toBe('?')
  })
})

describe('Take a look', () => {
  it('clears the notification and marks the task seen', () => {
    let ws = sample()
    const note = ws.notifications[0]!
    ws = workspaceReducer(ws, { type: 'lookedAt', notificationId: note.id, taskId: 'k8' })
    expect(ws.notifications.find((n) => n.id === note.id)).toBeUndefined()
    expect(ws.tasks.find((k) => k.id === 'k8')!.seen).toBe(true)
  })
})

describe('uploads', () => {
  it("keeps dropped files in the project as the user's uploads", () => {
    let ws = sample()
    const before = ws.assets.length
    ws = workspaceReducer(ws, { type: 'addUploads', files: [{ id: 'f1', name: 'coat.png', kind: 'image', url: 'blob:coat' }] })
    expect(ws.assets).toHaveLength(before + 1)
    expect(ws.assets.at(-1)).toMatchObject({ kind: 'upload', source: 'user', label: 'coat.png', url: 'blob:coat', media: 'image', step: 'ready', owner: null })
  })
})

describe('the edit version shown', () => {
  it('is the one picked in this window, else the final cut', () => {
    let ws = sample()
    const scene = ws.scenes.find((s) => s.files && s.files.scene.editVersions.length > 1)!
    expect(shownCutId(ws, scene.id)).toBe(scene.files!.scene.finalCutId)
    const other = scene.files!.scene.editVersions.find((v) => v.id !== scene.files!.scene.finalCutId)!
    ws = workspaceReducer(ws, { type: 'showCut', sceneId: scene.id, cutId: other.id })
    expect(shownCutId(ws, scene.id)).toBe(other.id)
  })
})

describe('cutting text by what the user sees as characters', () => {
  it('never splits an emoji', () => {
    expect(firstGraphemes('👍🏽👨‍👩‍👧🇸🇬abc', 3)).toBe('👍🏽👨‍👩‍👧🇸🇬')
    expect(newProjectWorkspace('一二三四五六七八九👍🏽十一', text).project.title).toBe('一二三四五六七八九👍🏽…')
  })
})

describe('story reasons and the world', () => {
  const waiver = { id: 'w1', rule: 'untouched', entityId: 'door', startFrame: 0, endFrame: 10, reason: 'the wind' } as const
  const kept = (ws: Workspace) => ws.scenes.find((s) => s.id === 'reading')!.files!.scene.waivers

  it('adds a reason to its scene and takes it away again', () => {
    const added = workspaceReducer(sample(), { type: 'addWaiver', sceneId: 'reading', waiver })
    expect(kept(added)).toEqual([waiver])
    expect(added.scenes.find((s) => s.id === 'visitor')!.files!.scene.waivers).toEqual([])
    expect(kept(workspaceReducer(added, { type: 'removeWaiver', sceneId: 'reading', waiverId: 'w1' }))).toEqual([])
  })

  it('changes the world every scene of the project plays in', () => {
    const ws = workspaceReducer(sample(), { type: 'projectWorld', world: { ...REAL_WORLD, gravity: 0 } })
    expect(ws.project.format.world.gravity).toBe(0)
  })
})

describe('marks of the physics check on the timeline', () => {
  const problem = (over: Partial<PhysicsProblem>): PhysicsProblem => ({
    rule: 'untouched',
    detail: 'speedsUp',
    entityId: 'door',
    startFrame: 10,
    endFrame: 20,
    ...over,
  })
  const stale = { id: 'w2', rule: 'speed', entityId: 'lin', startFrame: 5, endFrame: 6, reason: 'late' } as const

  it('makes one mark for the problems of a row whose frames meet, over all their frames', () => {
    const marks = physicsMarks({
      problems: [
        problem({}),
        problem({ detail: 'spinsUp' }),
        problem({ startFrame: 18, endFrame: 30 }),
        problem({ startFrame: 40, endFrame: 41 }),
        problem({ entityId: 'lin' }),
      ],
      staleWaivers: [stale],
    })
    expect(marks.map((m) => [m.entityId, m.startFrame, m.endFrame, m.problems.length, m.stale?.id])).toEqual([
      ['door', 10, 30, 3, undefined],
      ['door', 40, 41, 1, undefined],
      ['lin', 10, 20, 1, undefined],
      ['lin', 5, 6, 0, 'w2'],
    ])
    // In the order they start, a problem still to be dealt with before one a story reason keeps.
    const kept = physicsMarks({ problems: [problem({ waiver: { ...stale } }), problem({ startFrame: 18, endFrame: 30 })], staleWaivers: [] })
    expect(kept[0]!.problems.map((p) => [p.startFrame, !!p.waiver])).toEqual([
      [18, false],
      [10, true],
    ])
  })

  it('lists every problem once in the action check, opening its mark on it, at its own frames', () => {
    const entries = physicsEntries({ problems: [problem({}), problem({ startFrame: 18, endFrame: 30 })], staleWaivers: [stale] })
    expect(
      entries.map(({ mark, problem: p }) => [
        mark.startFrame,
        mark.endFrame,
        p?.startFrame ?? null,
        mark.problems[0]?.startFrame ?? null,
        mark.problems.length,
      ]),
    ).toEqual([
      [10, 20, 10, 10, 2],
      [18, 30, 18, 18, 2],
      [5, 6, null, null, 0],
    ])
  })

  it('counts only problems without a story reason', () => {
    expect(openProblems({ problems: [problem({}), problem({ waiver: { ...stale } })], staleWaivers: [] })).toHaveLength(1)
  })
})

describe('adjusting a walk path', () => {
  it('stops when another scene or the whole film is opened, since action ids are a scene of their own', () => {
    const editing = workspaceReducer(sample(), { type: 'setUi', ui: { pathOpId: 'meiEnter', preview: { kind: 'free' } } })
    expect(workspaceReducer(editing, { type: 'openScene', sceneId: 'visitor' }).ui.pathOpId).toBeNull()
    expect(workspaceReducer(editing, { type: 'openFilm' }).ui.pathOpId).toBeNull()
  })
})

describe('a task table with work left when the director is through', () => {
  type Step = Workspace['steps'][number]
  const step = (title: string, state: Step['state'] = 'todo'): Step => ({ title, state })
  const start = (): Workspace =>
    workspaceReducer(newProjectWorkspace('A girl reads a letter', text), { type: 'setSteps', steps: [step('Pictures', 'awaiting_user'), step('Videos')] })
  const end = (ws: Workspace, status: 'done' | 'failed' | 'stopped' = 'done'): Workspace =>
    workspaceReducer(ws, { type: 'taskStatus', taskId: ws.tasks.at(-1)!.id, status })
  const wentOn = (ws: Workspace): number => ws.messages.filter((m) => m.note === 'agent.tableOpen').length

  it('is gone on with, once for a table that does not change, and again after the user has spoken', () => {
    const once = end(start())
    expect(once.tasks.at(-1)).toMatchObject({ agentId: 'director', status: 'queued', content: 'agent.goOn' })
    const twice = end(once)
    expect(wentOn(twice)).toBe(1)
    expect(wentOn(end(workspaceReducer(twice, { type: 'send', agentId: 'director', text: 'Why did you stop?', attachments: [] })))).toBe(2)
  })

  it('is gone on with as long as it changes, up to five times without a word from the user', () => {
    let ws = start()
    for (let i = 0; i < 8; i++) ws = workspaceReducer(end(ws), { type: 'setSteps', steps: [step(`Videos ${i}`)] })
    expect(wentOn(ws)).toBe(5)
  })

  it('is left alone while somebody works or a question is open, when the turn was stopped or failed, and when all is done', () => {
    const ws = start()
    const taskId = ws.tasks.at(-1)!.id
    expect(wentOn(end(ws, 'stopped'))).toBe(0)
    expect(wentOn(end(ws, 'failed'))).toBe(0)
    expect(wentOn(end(workspaceReducer(ws, { type: 'setSteps', steps: [step('Videos', 'done')] })))).toBe(0)
    const busy = workspaceReducer(ws, {
      type: 'assign',
      from: 'director',
      agentName: byTemplate(ws, 'filming')!.name,
      title: 'Scene 1',
      content: 'Make scene 1',
    })
    expect(wentOn(workspaceReducer(busy, { type: 'taskStatus', taskId, status: 'done' }))).toBe(0)
    const card = { questions: [{ header: 'Q', question: 'Right?', multiSelect: false, options: [{ label: 'Yes' }, { label: 'No' }] }] }
    expect(wentOn(end(workspaceReducer(ws, { type: 'agentAsk', agentId: 'director', taskId, callId: 'c1', card })))).toBe(0)
    const running = workspaceReducer(ws, { type: 'backgroundStarted', jobId: 'j1', agentId: 'director', title: 'Set' })
    expect(wentOn(end(running))).toBe(0)
  })
})

describe('a row of the task table that waits for the user', () => {
  const rows = [
    { title: 'Pictures of Mei', state: 'awaiting_user' as const, files: ['generated/mei one.png'] },
    { title: 'Videos', state: 'todo' as const },
  ]
  const url = 'forelens-file://project/generated/mei%20one.png'
  const start = (): Workspace => {
    const ws = workspaceReducer(newProjectWorkspace('A girl reads a letter', text), { type: 'setSteps', steps: rows })
    return workspaceReducer(ws, {
      type: 'addToLibrary',
      files: [
        { url, title: 'Mei', shows: 'Mei' },
        { url: 'forelens-file://project/generated/tom.png', title: 'Tom', shows: 'Tom' },
      ],
    })
  }

  it('marks the director as asking until it is answered', () => {
    expect(isAsking(start(), 'director')).toBe(true)
    expect(isAsking(workspaceReducer(start(), { type: 'answerStep', title: 'Pictures of Mei' }), 'director')).toBe(false)
  })

  it('is done once agreed to, with the pictures it shows and no others agreed to, and the director is told', () => {
    const ws = workspaceReducer(start(), { type: 'answerStep', title: 'Pictures of Mei' })
    expect(ws.steps.map((s) => s.state)).toEqual(['done', 'todo'])
    expect(ws.assets.map((a) => [a.name, a.step])).toEqual([
      ['Mei', 'ready'],
      ['Tom', 'verifying'],
    ])
    expect(ws.messages.at(-1)).toMatchObject({ agentId: 'director', from: 'user', text: 'table.agreed' })
  })

  it('goes back to work with what the user wants changed, and agrees to nothing', () => {
    const ws = workspaceReducer(start(), { type: 'answerStep', title: 'Pictures of Mei', change: 'Shorter hair' })
    expect(ws.steps[0]!.state).toBe('in_progress')
    expect(ws.assets[0]!.step).toBe('verifying')
    expect(ws.messages.at(-1)).toMatchObject({ agentId: 'director', from: 'user', text: 'table.toChange' })
  })

  it('can be turned down without a word', () => {
    const ws = workspaceReducer(start(), { type: 'answerStep', title: 'Pictures of Mei', change: '' })
    expect(ws.steps[0]!.state).toBe('in_progress')
    expect(ws.messages.at(-1)).toMatchObject({ agentId: 'director', from: 'user', text: 'table.refused' })
  })

  it('always leads to what it is about: what the director says, its files, else the film, or the script while there is none', () => {
    const step = { title: 'The film', state: 'awaiting_user' as const }
    expect(shownFor(sample(), { ...step, shows: ['plan', 'shots'] })).toEqual(['plan', 'shots'])
    expect(shownFor(sample(), { ...step, files: ['story.md'] })).toEqual([])
    expect(shownFor(start(), step)).toEqual(['script'])
    const all = sample()
    const filmed = { ...all, scenes: all.scenes.filter((s) => versionInUse(all, s.id)) }
    expect(shownFor(filmed, step)).toEqual(['film'])
  })
})

describe('a question waiting for the user', () => {
  const card = { questions: [{ header: 'Q', question: 'Make it at night?', multiSelect: false, options: [{ label: 'Yes' }, { label: 'No' }] }] }
  const asked = (): Workspace => {
    const ws = newProjectWorkspace('A girl reads a letter', text)
    const director = byTemplate(ws, 'director')!
    const filming = byTemplate(ws, 'filming')!
    const given = workspaceReducer(ws, { type: 'assign', from: director.id, agentName: filming.name, title: 'Scene 1', content: 'Make scene 1' })
    const taskId = given.tasks.at(-1)!.id
    const waiting = workspaceReducer(given, { type: 'agentAsk', agentId: filming.id, taskId, callId: 'c1', card })
    return workspaceReducer(waiting, { type: 'taskStatus', taskId, status: 'done' })
  }

  it('still waits after the agent has finished, and the director sees that', () => {
    const ws = asked()
    const [director, filming] = [byTemplate(ws, 'director')!.id, byTemplate(ws, 'filming')!.id]
    expect(isAsking(ws, filming)).toBe(true)
    expect(handedOut(ws, director)).toMatchObject([{ agentId: filming, title: 'Scene 1', asking: true }])
    const later = workspaceReducer(ws, { type: 'send', agentId: filming, text: 'Make it longer', attachments: [] })
    expect(isAsking(later, filming)).toBe(true)
    expect(isAsking(workspaceReducer(later, { type: 'agentAnswered', callId: 'c1', answers: [{ index: 0, selected: ['No'] }] }), filming)).toBe(false)
  })

  it('shows a background job and a question only on the piece of work they belong to', () => {
    let ws = newProjectWorkspace('A girl reads a letter', text)
    const [director, filming] = [byTemplate(ws, 'director')!.id, byTemplate(ws, 'filming')!]
    const give = (title: string): Workspace['tasks'][number] => {
      ws = workspaceReducer(ws, { type: 'assign', from: director, agentName: filming.name, title, content: `Make ${title}` })
      return ws.tasks.at(-1)!
    }
    const end = (task: Workspace['tasks'][number], status: Workspace['tasks'][number]['status']): void =>
      void (ws = workspaceReducer(ws, { type: 'taskStatus', taskId: task.id, status }))
    end(give('Given up yesterday'), 'stopped')
    end(give('Failed yesterday'), 'failed')
    const now = give('Scene 1')
    ws = workspaceReducer(ws, { type: 'backgroundStarted', jobId: 'j1', agentId: filming.id, title: 'Set', reportTo: now.reportTo! })
    end(now, 'done')
    expect(handedOut(ws, director)).toMatchObject([{ title: 'Scene 1', doing: 'Set', asking: false }])
    const next = give('Scene 2')
    ws = workspaceReducer(ws, { type: 'agentAsk', agentId: filming.id, taskId: next.id, callId: 'c1', card })
    expect(handedOut(ws, director)).toMatchObject([
      { title: 'Scene 1', doing: 'Set', asking: false },
      { title: 'Scene 2', doing: '', asking: true },
    ])
  })

  it('gives a refusal to the agent as new work that still goes back to the director', () => {
    const ws = asked()
    const message = ws.messages.find((m) => m.ask)!
    const next = workspaceReducer(ws, {
      type: 'answerLate',
      message: { ...message, ask: { ...message.ask!, answers: [{ index: 0, selected: ['No'], other: 'more rain' }] } },
    })
    expect(next.tasks.at(-1)).toMatchObject({ agentId: message.agentId, status: 'queued', reportTo: { brief: 'Make scene 1' } })
    expect(next.messages.at(-1)).toMatchObject({ from: 'user', text: 'Make it at night?\n→ No · more rain' })
  })
})

describe('the name of a person in a scene', () => {
  it("is the actor's in the list of agents, and the scene file's for someone without an actor", () => {
    const ws = sample()
    const entities = ws.scenes.find((s) => s.id === 'reading')!.files!.scene.entities
    expect(shownNames(ws, entities)['lin']).toBe(entities['lin']!.name)
    const renamed = { ...ws, agents: ws.agents.map((a) => (a.boundEntityId === 'lin' ? { ...a, name: 'Grace', boundEntityId: entities['lin']!.name } : a)) }
    expect(shownNames(renamed, entities)).toMatchObject({ lin: 'Grace', mei: entities['mei']!.name })
    expect(nameOf(renamed, 'lin')).toBe('Grace')
    expect(shownNames({ ...ws, agents: [] }, entities)['lin']).toBe(entities['lin']!.name)
  })
})

describe('the asset library', () => {
  const needed = (name: string, kind: 'reference' | 'location'): Workspace['assets'][number] => ({
    id: `need-${name}`,
    kind,
    owner: null,
    label: `${name}: as written`,
    url: null,
    media: 'image',
    source: 'needed',
    step: 'awaiting_confirm',
    trial: false,
  })
  const start = (): Workspace => ({ ...sampleWorkspace((k) => k), assets: [needed('Bo', 'reference'), needed('Attic', 'location')] })
  const add = (ws: Workspace, file: string, shows?: string, inUse?: boolean): Workspace =>
    workspaceReducer(ws, {
      type: 'addToLibrary',
      files: [
        { url: `forelens-file://project/generated/${file}`, title: file, ...(shows === undefined ? {} : { shows }), ...(inUse === undefined ? {} : { inUse }) },
      ],
    })
  const states = (ws: Workspace): string[] => ws.assets.map((a) => `${a.name ?? a.label} ${a.url?.split('/').pop() ?? '-'} ${a.step}`)

  it('takes a generated picture in the place of the missing one, to be looked at', () => {
    const ws = add(start(), 'bo.png', 'Bo')
    expect(states(ws)).toEqual(['Attic: as written - awaiting_confirm', 'Bo bo.png verifying'])
    expect(ws.assets[1]!.label).toBe('Bo: as written')
    expect(add(ws, 'bo.png').assets).toHaveLength(2)
  })
  it('uses one picture of a character and several of a place', () => {
    let ws = add(add(start(), 'bo1.png', 'Bo', true), 'bo2.png', 'Bo', true)
    expect(states(ws).slice(1)).toEqual(['Bo bo1.png verifying', 'Bo bo2.png ready'])
    ws = add(add(start(), 'a1.png', 'Attic', true), 'a2.png', 'Attic', true)
    expect(states(ws).slice(1)).toEqual(['Attic a1.png ready', 'Attic a2.png ready'])
  })
  it('keeps a voice beside the pictures of a character, one in use at a time', () => {
    let ws = add(add(start(), 'bo1.wav', 'Bo', true), 'bo.png', 'Bo', true)
    expect(states(ws)).toEqual(['Attic: as written - awaiting_confirm', 'Bo bo1.wav ready', 'Bo bo.png ready'])
    expect(states(add(start(), 'bo1.wav', 'Bo', true))).toContain('Bo: as written - awaiting_confirm')
    expect(ws.assets[1]).toMatchObject({ kind: 'sound', media: 'audio' })
    ws = add(ws, 'bo2.wav', 'Bo', true)
    expect(states(ws).slice(1)).toEqual(['Bo bo1.wav verifying', 'Bo bo.png ready', 'Bo bo2.wav ready'])
  })
  it('puts a file of the user under the name the agent gives it', () => {
    let ws = workspaceReducer(start(), {
      type: 'addUploads',
      files: [{ id: 'f1', name: 'me.png', kind: 'image', url: 'forelens-file://project/generated/me.png' }],
    })
    ws = add(ws, 'me.png', 'Bo', true)
    expect(ws.assets.at(-1)).toMatchObject({ name: 'Bo', label: 'Bo: as written', kind: 'upload', step: 'ready', source: 'user' })
    expect(ws.assets).toHaveLength(2)
  })
  it('moves a picture from a wrong name, which then needs one again', () => {
    const wrong = add(start(), 'a.png', 'Bo', true)
    expect(states(add(wrong, 'a.png'))).toEqual(states(wrong))
    const right = add(wrong, 'a.png', 'Attic')
    expect(right.assets.map((a) => [a.name, a.label, a.url !== null, a.kind, a.step])).toEqual([
      ['Attic', 'Attic: as written', true, 'location', 'verifying'],
      ['Bo', 'Bo: as written', false, 'reference', 'awaiting_confirm'],
    ])
    expect(states(add(wrong, 'a.png', ''))).toEqual(['Attic: as written - awaiting_confirm', 'a.png a.png ready', 'Bo - awaiting_confirm'])
    expect(states(add(add(start(), 'a.png', 'Bo', true), 'a.png', undefined, false))).toContain('Bo a.png verifying')
  })
})
