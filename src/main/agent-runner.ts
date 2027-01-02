import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { AskUserSchema } from '../shared/ask-user.js'
import type { ChatMessage } from '../shared/workspace/records.js'
import {
  ASK_DIRECTOR_TOOL,
  ASK_USER_TOOL,
  ASSIGN_TOOL,
  BACKGROUND_TOOL,
  changeCrew,
  STOP_TOOL,
  StopSchema,
  stoppable,
  CREW_TOOL,
  CrewChangeSchema,
  TABLE_TOOL,
  PLAN_TOOL,
  forgetRun,
  toolsAddress,
  type Answer,
  type AskUser,
  type Tool,
} from './agent-tools.js'
import { programOf } from '../shared/agents.js'
import { isFinal } from '../shared/film-models.js'
import { WEB_TOOLS } from './web.js'
import { affectedBy } from './film-library.js'
import { filmTools } from './film-tools.js'
import { lookAtMade, type AsActor } from './look-at-made.js'
import { ANSWER_TOOL, answerActors, saidOfPlan } from './actors.js'
import type { Studio } from './studio.js'
import { noteMaker, sampleOf } from './made-by.js'
import { whileSending } from './asked-once.js'
import type { Fault, Judge } from './judging.js'
import { lookAtFullSize } from './full-size.js'
import { directorSays } from './director-says.js'
import { decided, DRAWS, drawingMessage, drawingTools, pointsCard, type Point } from './draw-question.js'
import { SOUND_OF_PICTURE } from '../shared/film-models.js'
import { mediaOf } from '../shared/made-files.js'
import { writeProjectRules } from './project-rules.js'
import { filesIn, setWaiting, submitTask, waitForTask, type WaitingTask } from './gateway.js'
import type { GenerationRequest, Task } from '../shared/workspace/records.js'
import { loadChat, loadProjectWorker, loadRecords } from './chat-log.js'
import { readLibrary } from '../shared/workspace/pictures.js'
import { byKey, DIRECTOR, THINGS } from '../shared/review.js'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { running, calls, jobs, stopAgent, outlasting, madeFor, inBackground, askedIn, unheard } from './agent-work.js'
import { run as runProgram } from './agent-process.js'
import { windowsSandbox } from './codex-sandbox.js'
import { type AgentRun, type AgentEvent, loadSession, skillsAnew, type Project, type AgentTool } from './agent-run.js'
import { writePlan, writeTable } from './director-tools.js'
import { runClaude, runCodex, runAcp } from './agent-drivers.js'

// The folder an agent works in for a project kept in memory: one per project under the projects folder.
export function agentWorkdir(projectsDir: string, projectId: string): string {
  const dir = join(projectsDir, '.forelens-agents', projectId)
  mkdirSync(dir, { recursive: true })
  return dir
}

// What the director has of the film tools.
const DIRECTORS = ['check_scene', 'review_film', 'accept_result', 'photograph_page', 'listen', 'subtitles', 'take_apart', 'trace', 'export_edit', 'export_film']
const BACKGROUND_NOTE =
  'You are now a background worker for this agent. Do the job in the brief completely, without asking the user anything. You have no `generate` here: where something is to be generated, prepare it, its words and files, and say in your report that it is ready to be sent. Then reply with a short report: what you made or changed, where, and anything left open.'

// The cards an agent is waiting at, by call id. Whether it still was says if the answer reached it.
const asking = new Map<string, { runId: string; signal: AbortSignal | undefined; answer(answers: Answer): void }>()
// Without the cards ForeLens put up in a turn that is over.
export const stillAsked = (messages: ChatMessage[]): ChatMessage[] => messages.filter((m) => !m.ask?.card.renewed || m.ask.answers || asking.has(m.ask.callId))
export function answerAsk(callId: string, answers: Answer): boolean {
  const card = asking.get(callId)
  asking.delete(callId)
  // What goes on after its turn still waits for its card.
  if (!card || (card.signal ? card.signal.aborted : !running.has(card.runId))) return false
  card.answer(answers)
  return true
}

// The turn of each agent that goes on, or has been stopped and whose program is not gone yet.
const turns = new Map<string, Promise<void>>()
// Runs one turn of an agent, streaming its reply text, then the whole reply or an error.
export async function runAgent(run: AgentRun, emit: (event: AgentEvent) => void): Promise<void> {
  const own = `${run.cwd}\n${run.agentId}`
  const before = turns.get(own)
  let gone = (): void => undefined
  const turn = new Promise<void>((resolve) => (gone = resolve))
  turns.set(own, turn)
  const tell = (event: AgentEvent): void => {
    if (event.runId === run.runId && (event.kind === 'done' || event.kind === 'error')) {
      gone()
      if (turns.get(own) === turn) turns.delete(own)
    }
    emit(event)
  }
  // The window lets the next turn go as soon as one is stopped, and both would write in the same session of the agent.
  let stopped = false
  running.set(run.runId, { kill: () => (stopped = true) })
  await before
  if (stopped) {
    running.delete(run.runId)
    return tell({ runId: run.runId, kind: 'error', message: 'stopped' })
  }
  try {
    await startTurn(run, tell)
  } catch (error) {
    running.delete(run.runId)
    tell({ runId: run.runId, kind: 'error', message: error instanceof Error ? error.message : String(error) })
  }
}
async function startTurn(run: AgentRun, emit: (event: AgentEvent) => void): Promise<void> {
  // The user can stop a turn before its program is there.
  let stopped = false
  running.set(run.runId, { kill: () => (stopped = true) })
  writeProjectRules(run.cwd)
  const ask = (card: AskUser, signal?: AbortSignal): Promise<Answer> => {
    const callId = randomUUID()
    // In the chat of the agent whose work it is, also when its turn is over or a background job of it asks.
    emit({ runId: run.runId, kind: 'ask', projectId: run.projectId, agentId: run.agentId.replace(/\.job-.*$/, ''), callId, card })
    return new Promise<Answer>((answer, reject) => {
      asking.set(callId, { runId: run.runId, signal, answer })
      // Work that is stopped waits for nobody, and the next card does not wait for this one.
      signal?.addEventListener('abort', () => asking.delete(callId) && reject(signal.reason))
    })
  }
  const submit = (generation: GenerationRequest, signal: AbortSignal): Promise<string> | void => {
    const project = { cwd: run.cwd, projectId: run.projectId }
    const card = { agentId: run.agentId, reportTo: run.reportTo }
    const key = run.studio!.gatewayKey()
    if (running.has(run.runId))
      return submitGeneration(
        project,
        key,
        { ...card, callId: randomUUID(), ...(run.background ? {} : { inTurn: true as const }) },
        generation,
        run.studio!,
        emit,
      )
    const [callId] = [...calls].find(([, all]) => [...all].some((c) => c.stop.signal === signal))!
    // What is paid for cannot be stopped any more.
    jobs.delete(callId)
    return generateNow(project, key, { ...card, callId }, generation, run.studio!, emit)
  }
  // Changed by the director as the turn goes on, so that an agent just taken in can be given work.
  let crew = run.crew
  const names = (): string[] => crew.map((a) => a.name)
  const lead = crew.find((a) => a.template === 'director')
  const ownName = crew.find((a) => a.id === run.agentId.replace(/\.job-.*$/, ''))?.name ?? 'ForeLens'
  // One card after the other, when several scenes are judged at once.
  let before: Promise<unknown> = Promise.resolve()
  const askWhetherGoodEnough: NonNullable<Judge['user']> = ({ stage, title, left, given, advice }, signal) => {
    const said = advice && `**${run.text('review.ask.director')}** ${advice}`
    const what = [title, run.text(`review.stage.${stage}`)].filter(Boolean).join(' · ').slice(0, 80)
    const answered = before.then(async () => {
      const points = run.studio && (await drawnFor(run, run.studio, what, left, given, signal))
      if (points) {
        const card = pointsCard(points, run.text('review.ask.header'), run.text, said)
        return decided(points, card, await ask(card, signal), left.length)
      }
      const [goOn, again] = [run.text('review.ask.goOn'), run.text('review.ask.again')]
      const card: AskUser = {
        renewed: true,
        questions: [
          {
            header: run.text('review.ask.header'),
            question: run.text(said ? 'review.ask.directed' : 'review.ask.question', { what }),
            detail: [
              ...(said ? [`${said}\n`] : []),
              ...left.map((f) => `- **${run.text(`review.weight.${f.weight ?? 'major'}`)}** ${[f.noticed, f.mend].filter(Boolean).join(' ')}`),
            ]
              .join('\n')
              .slice(0, 12_000),
            multiSelect: false,
            options: (left.some((f) => f.weight === 'severe') ? [again, goOn] : [goOn, again]).map((label) => ({ label })),
          },
        ],
      }
      const [answer] = await ask(card, signal)
      return { goOn: !answer?.other && !!answer?.selected.includes(goOn), said: answer?.other ?? '' }
    })
    before = answered.catch(() => undefined)
    return answered
  }
  // The card comes up by itself wherever the work goes on: one that waited for the agent to ask again never came.
  // What the director made goes straight to the user.
  const judge: Judge = Object.assign(judgeIn(run), {
    user: askWhetherGoodEnough,
    ...(run.director || !lead ? {} : { director: directorSays(asActorIn(run, run.program, run.text, emit), run.text) }),
  })
  const tools: Tool[] = run.only ?? [
    ...(run.background
      ? []
      : [
          {
            ...ASK_USER_TOOL,
            run: async (raw: unknown, signal: AbortSignal) => {
              const card = AskUserSchema.safeParse(raw)
              if (!card.success) return { text: z.prettifyError(card.error), error: true }
              const gone = card.data.questions.flatMap((q) => q.options.flatMap((o) => (o.picture && !isPicture(run.cwd, o.picture) ? [o.picture] : [])))
              if (gone.length > 0) return { text: `There is no picture ${gone.join(', ')} in the project folder.`, error: true }
              return { text: JSON.stringify({ answers: await ask(card.data, signal) }) }
            },
          },
          {
            ...BACKGROUND_TOOL,
            run: async (raw: unknown) => {
              const args = z.object({ title: z.string().min(1), brief: z.string().min(1) }).safeParse(raw)
              if (!args.success) return { text: z.prettifyError(args.error), error: true }
              startBackground(run, args.data.title, args.data.brief, emit)
              return {
                text: 'Started in the background. Its report comes to you as a new message, and only once this reply of yours has ended: do not sleep, wait or check for it here. Tell the user what you started and end your reply.',
              }
            },
          },
        ]),
    ...(run.background
      ? []
      : [
          {
            ...STOP_TOOL,
            run: async (raw: unknown) => {
              const args = StopSchema.safeParse(raw)
              if (!args.success) return { text: z.prettifyError(args.error), error: true }
              // The window writes the file half a second after a change; work that ended meanwhile is left as it is.
              const tasks = stoppable((loadRecords(run.cwd) as { tasks?: Task[] } | null)?.tasks ?? [], run)
              const own = [...jobs].filter(([, job]) => job.projectId === run.projectId && (run.director || job.agentId === run.agentId))
              const list = [
                ...tasks.map((k) => ({
                  id: k.id,
                  line: `${crew.find((a) => a.id === k.agentId)?.name ?? k.agentId}, ${k.status === 'queued' ? 'waiting' : 'going on'}${k.assignedBy === 'user' ? ', said by the user' : ''}: ${k.content.slice(0, 160)}`,
                })),
                ...own.map(([id, job]) => ({ id, line: `${crew.find((a) => a.id === job.agentId)?.name ?? job.agentId}, in the background: ${job.title}` })),
              ]
              const now = list.map((x) => `- ${x.id}: ${x.line}`).join('\n') || 'Nothing is going on or waiting.'
              if (args.data.ids.length === 0) return { text: now }
              const strange = args.data.ids.filter((id) => !list.some((x) => x.id === id))
              if (strange.length > 0) return { text: `There is no such work now: ${strange.join(', ')}. What there is:\n${now}`, error: true }
              const { why } = args.data
              if (!why) return { text: 'Say in `why` what it is stopped for: the agent is told, or it begins the same again.', error: true }
              const taskIds = args.data.ids.filter((id) => !jobs.has(id))
              if (taskIds.length > 0)
                emit({ runId: run.runId, kind: 'stopWork', taskIds, by: crew.find((a) => a.id === run.agentId)?.name ?? run.agentId, why })
              for (const id of args.data.ids) if (jobs.has(id)) stopAgent(id)
              return { text: 'Stopped. Tell the user what was stopped.' }
            },
          },
        ]),
    // It takes minutes, so the director can have it done in the background and stay there for the user.
    ...(run.director
      ? [
          {
            ...PLAN_TOOL,
            run: async (raw: unknown, signal: AbortSignal) => {
              const answer = await writePlan(run, raw, judge, signal, emit)
              void tellOfPlan(run, emit)
              return answer
            },
          },
          { ...ANSWER_TOOL, run: async (raw: unknown) => answerActors(run.cwd, raw) },
        ]
      : []),
    ...(run.director && !run.background
      ? [
          {
            ...ASSIGN_TOOL,
            run: async (raw: unknown) => {
              const args = z.object({ agent: z.string().min(1), title: z.string().min(1), task: z.string().min(1) }).safeParse(raw)
              if (!args.success) return { text: z.prettifyError(args.error), error: true }
              if (!names().includes(args.data.agent))
                return { text: `There is no agent named ${args.data.agent}. The crew: ${names().join(', ')}.`, error: true }
              emit({ runId: run.runId, kind: 'assign', agent: args.data.agent, title: args.data.title, task: args.data.task })
              return {
                text: `Handed to ${args.data.agent}; it starts once your reply is finished. Tell the user what you gave ${args.data.agent} to do and that you will check it when it comes back.`,
              }
            },
          },
          {
            ...TABLE_TOOL,
            run: (raw: unknown, signal: AbortSignal) => writeTable(run, raw, names(), judge, signal, emit),
          },
        ]
      : []),
    ...(run.background || !lead
      ? []
      : lead.id === run.agentId
        ? [
            {
              ...CREW_TOOL,
              run: async (raw: unknown) => {
                const args = CrewChangeSchema.safeParse(raw)
                if (!args.success) return { text: z.prettifyError(args.error), error: true }
                const change = changeCrew(crew, args.data)
                if (typeof change === 'string') return { text: change, error: true }
                crew = [...crew.filter((a) => !change.remove.includes(a.id)), ...change.add]
                emit({ runId: run.runId, kind: 'crew', ...change })
                return {
                  text: `The crew is now: ${crew.map((a) => `${a.name} (${a.template})`).join(', ')}. Tell the user, and bring the task table in line where it names someone who left.`,
                }
              },
            },
          ]
        : [
            {
              ...ASK_DIRECTOR_TOOL,
              run: async (raw: unknown) => {
                const args = z.object({ title: z.string().min(1), request: z.string().min(1) }).safeParse(raw)
                if (!args.success) return { text: z.prettifyError(args.error), error: true }
                emit({ runId: run.runId, kind: 'assign', agent: lead.name, title: args.data.title, task: args.data.request })
                return {
                  text: `Passed on to ${lead.name}, who takes it up once your reply is finished and answers the user in its own chat. Tell the user so; you are done with it.`,
                }
              },
            },
          ]),
    // The director checks; shooting and making is the crew's.
    ...(run.studio
      ? filmTools(
          run.cwd,
          run.studio,
          run.agentId,
          judge,
          run.background ? undefined : { submit, spokenTo: () => unheard(run.runId) },
          asActorIn(run, run.program, run.text, emit),
        ).filter((t) => !run.director || DIRECTORS.includes(t.name))
      : []),
    // Whether a program can search by itself depends on the account or key the user gave it.
    ...WEB_TOOLS,
    ...(run.studio?.outside.tools(run.cwd, ask) ?? []),
    ...(run.studio?.computer.tools(run.cwd, ownName, ask) ?? []),
    ...(run.studio?.outsideFiles.tools(run.cwd, ownName, ask) ?? []),
  ]
  run = { ...run, tools: await toolsAddress(run.runId, run.only ? tools : tools.map((t) => outlasting(run, t, emit))), toolNames: tools.map((t) => t.name) }
  // Claude Code goes on with the instructions a session began with unless it is told not to; older ones know no such setting.
  const anew = run.program === 'claude' && (await runProgram('claude', ['--help'])).out.includes('--system-prompt-snapshot')
  const sandbox =
    run.program === 'codex' && process.platform === 'win32' ? await windowsSandbox(() => emit({ runId: run.runId, kind: 'tool', tool: 'limits' })) : null
  if (stopped) {
    running.delete(run.runId)
    forgetRun(run.runId)
    return emit({ runId: run.runId, kind: 'error', message: 'stopped' })
  }
  const fresh = loadSession(run.cwd, run.agentId, run.program) === null
  const models = (dir: string): string[] => (existsSync(join(run.cwd, dir)) ? readdirSync(join(run.cwd, dir)) : [])
  const inProject = `Built-in models (world/prefabs): ${
    models('world/prefabs')
      .map((f) => f.replace(/\.json$/, ''))
      .join(', ') || 'none yet'
  }. Model files in models/: ${models('models').join(', ') || 'none yet'}.`
  const skills = skillsAnew(run)
  const start = (isNew: boolean): string =>
    `${isNew ? '' : skills}${isNew && run.history ? `Earlier conversation in this project, held in another session:\n\n${run.history}\n\nCarry on from there. Now:\n\n` : ''}${run.message}\n\n${inProject}`
  if (run.program === 'claude') runClaude({ ...run, message: start(fresh) }, anew, emit)
  else if (run.program === 'codex') runCodex({ ...run, message: start(fresh) }, sandbox, emit)
  else runAcp(run, start, run.background ? null : ask, emit)
}
// In the actor's own chat, as their work, so that the user sees who looked and what they said.
const asActorIn =
  (run: Project, program: AgentRun['program'], text: Studio['text'], emit: (event: AgentEvent) => void, of?: { files: string[]; job: string }): AsActor =>
  (name, title, look) => {
    const { agents } = readLibrary(loadRecords(run.cwd))
    // A project from before there was one for the places and things has them from when the window saves it next.
    const agentId =
      name === THINGS
        ? (agents.find((a) => a.template === 'audiovisual')?.id ?? 'audiovisual')
        : agents.find((a) => (name === DIRECTOR ? a.template === 'director' : a.boundEntityId === name))!.id!
    const own = byKey(name)
    const judge = judgeIn({ ...run, program, agentId, text })
    return new Promise((resolve) =>
      inBackground(
        { projectId: run.projectId, agentId },
        text(`own.job${own}`, { title }),
        async () => {
          const said = await look(judge).catch((error: unknown) =>
            text('gen.looked.failed', { reason: error instanceof Error ? error.message : String(error) }),
          )
          resolve(said)
          return `${of ? text(`own.said${own}`, { title, files: of.files.join(', ') }) : text(`own.saidOf${own}`, { title })}\n\n${said}`
        },
        emit,
        { jobId: `own-${of?.job ?? randomUUID()}-${agentId}`, reportTo: null, said: true },
      ),
    )
  }
// What the actors, and the one who has the places and things, found in the plan goes into their chats too, once there is an agent for each: the
// window takes them in with the plan and saves them a moment later.
const toldOfPlan = new Set<string>()
async function tellOfPlan(run: AgentRun, emit: (event: AgentEvent) => void): Promise<void> {
  for (let i = 0; i < 6; i++) {
    const kept = loadChat(run.cwd)
    for (const { agentId, by, stage, at, said } of saidOfPlan(run.cwd, run.text)) {
      const title = run.text(`review.stage.${stage}`)
      const jobId = `own-plan-${agentId}-${at}`
      if (toldOfPlan.has(jobId) || kept.some((m) => m.id === `job-${jobId}`)) continue
      toldOfPlan.add(jobId)
      inBackground(
        { projectId: run.projectId, agentId },
        run.text(`own.job${byKey(by)}`, { title }),
        async () => `${run.text(`own.saidOf${byKey(by)}`, { title })}\n\n${said}`,
        emit,
        {
          jobId,
          reportTo: null,
          said: true,
        },
      )
    }
    await new Promise((done) => setTimeout(done, 1000))
  }
}
const following = new Set<string>()

// Waits for a generation at the gateway, also when ForeLens is closed before it ends: the project keeps the task until
// its result is in and somebody who did not make it has looked at it, and opening the project again goes on from there.
async function follow(run: Project, key: string, task: WaitingTask, studio: Studio, emit: (event: AgentEvent) => void): Promise<string> {
  following.add(task.id)
  setWaiting(run.cwd, task, true)
  try {
    const got = task.got ?? (await fetched(run, key, task, studio))
    setWaiting(run.cwd, { ...task, got }, true)
    return await lookedAt(run, key, task, studio, got, emit)
  } finally {
    following.delete(task.id)
    setWaiting(run.cwd, task, false)
  }
}
async function lookedAt(
  run: Project,
  key: string,
  task: WaitingTask,
  studio: Studio,
  { report, files }: { report: string; files: string[] },
  emit: (event: AgentEvent) => void,
): Promise<string> {
  // Judged by the one who does the project's work, who can be another than when it was asked for.
  const worker = loadProjectWorker(run.cwd)
  const sample = task.model && isFinal(task.model) ? task.from?.find((f) => sampleOf(run.cwd, f)) : undefined
  if (worker && sample && files[0]) {
    const judge = judgeIn({ ...run, program: programOf(worker), agentId: task.agentId, text: studio.text })
    const scenes = madeFor(task).scenes
    return `${report}\n\n${await lookAtFullSize(run.cwd, studio, judge, { title: task.title, sample, scenes }, files[0], { key, agentId: task.agentId })}`
  }
  const looked =
    worker && task.prompt
      ? await lookAtMade(
          run.cwd,
          studio,
          judgeIn({ ...run, program: programOf(worker), agentId: task.agentId, text: studio.text }),
          {
            title: task.title,
            prompt: task.prompt,
            from: task.from ?? [],
            scenes: madeFor(task).scenes,
            scene: task.scene,
            shows: task.shows,
            anew: task.anew,
          },
          files,
          { key, agentId: task.agentId },
          // The same again when ForeLens was closed meanwhile and the look is made anew.
          asActorIn(run, programOf(worker), studio.text, emit, { files, job: task.id }),
        )
      : ''
  // Whoever mends it is told at once where the fault can have come in, and what else rests on that.
  const affected = looked ? affectedBy(run.cwd, files) : ''
  return looked ? `${report}\n\n${looked}${affected ? `\n\n${affected}` : ''}` : report
}
async function fetched(run: Project, key: string, task: WaitingTask, studio: Studio): Promise<{ report: string; files: string[] }> {
  try {
    const got = await waitForTask(run.cwd, key, task, studio.text)
    const { sample } = got
    let { report, files } = got
    // It gives back the clip with its sound in it; what is wanted, and judged, is the sound.
    if (task.model === SOUND_OF_PICTURE)
      files = await Promise.all(
        files.map(async (file) => {
          const sound = file.replace(/\.\w+$/, '.wav')
          writeFileSync(join(run.cwd, sound), await studio.window({ kind: 'takeSound', root: run.cwd, file, from: 0, to: null }))
          rmSync(join(run.cwd, file))
          report = report.replace(file, sound)
          return sound
        }),
      )
    for (const file of files) {
      noteMaker(run.cwd, file, task.agentId, task.from, sample ? { sample } : {})
      studio.addToLibrary(run.cwd, {
        file,
        title: task.title,
        ...(task.shows ? { shows: task.shows } : {}),
        ...(task.state ? { state: task.state } : {}),
        ...(task.scenes ? { scenes: task.scenes } : {}),
      })
    }
    // The app itself shows the clip: the agent may be busy, or waiting for the user, for a long time.
    const clip = task.scene ? files.find((f) => /\.(mp4|webm|mov)$/.test(f)) : undefined
    if (!clip) return { report: task.shows ? `${report}\n\n${studio.text('gen.done.library', { name: task.shows })}` : report, files }
    studio.realVideo(run.cwd, task.scene!, clip)
    return { report: `${report}\n\n${studio.text('gen.done.placed')}`, files }
  } catch (error) {
    if (task.scene) studio.realVideo(run.cwd, task.scene, null)
    throw error
  }
}
export function followTask(run: Project, key: string, task: WaitingTask, studio: Studio, emit: (event: AgentEvent) => void): void {
  if (following.has(task.id)) return
  inBackground({ projectId: run.projectId, agentId: task.agentId }, task.title, () => follow(run, key, task, studio, emit), emit, {
    jobId: task.job ?? task.id,
    reportTo: task.reportTo ?? null,
    made: madeFor(task),
  })
}
function submitGeneration(
  run: Project,
  key: string | null,
  card: { callId: string; agentId: string; reportTo?: Task['reportTo']; inTurn?: true },
  generation: GenerationRequest,
  studio: Studio,
  emit: (event: AgentEvent) => void,
): void {
  inBackground({ projectId: run.projectId, agentId: card.agentId }, generation.title, () => generateNow(run, key, card, generation, studio, emit), emit, {
    jobId: card.callId,
    reportTo: card.inTurn ? undefined : (card.reportTo ?? null),
    made: madeFor(generation),
    keep: { cwd: run.cwd, asked: askedIn(generation.input), reportTo: card.reportTo },
  })
}
async function generateNow(
  run: Project,
  key: string | null,
  card: { callId: string; agentId: string; reportTo?: Task['reportTo'] },
  { title, model, input, scene, shows, state, anew, scenes }: GenerationRequest,
  studio: Studio,
  emit: (event: AgentEvent) => void,
): Promise<string> {
  let id: string
  try {
    if (!key) throw new Error(studio.text('gen.noKey'))
    id = await whileSending(card.callId, run.cwd, title, () => submitTask(run.cwd, key, model, input, studio.text))
  } catch (error) {
    if (scene) studio.realVideo(run.cwd, scene, null)
    throw error
  }
  return follow(
    run,
    key,
    {
      id,
      title,
      model,
      agentId: card.agentId,
      job: card.callId,
      from: filesIn(run.cwd, input),
      ...(typeof input['prompt'] === 'string' ? { prompt: input['prompt'] } : {}),
      ...(scene ? { scene } : {}),
      ...(shows ? { shows } : {}),
      ...(state ? { state } : {}),
      ...(anew ? { anew } : {}),
      ...(scenes ? { scenes } : {}),
      ...(card.reportTo ? { reportTo: card.reportTo } : {}),
    },
    studio,
    emit,
  )
}

// Someone new, of the same program, who is told only what is here and has only these tools.
type Parent = Pick<AgentRun, 'cwd' | 'projectId' | 'program' | 'agentId' | 'text'>
function someoneNew(
  { cwd, projectId, program, text, agentId }: Parent,
  instructions: string,
  message: string,
  only: Tool[],
  signal?: AbortSignal,
): Promise<void> {
  const runId = randomUUID()
  signal?.addEventListener('abort', () => stopAgent(runId))
  return new Promise<void>((resolve, reject) => {
    void runAgent(
      {
        cwd,
        projectId,
        program,
        text,
        runId,
        agentId: `${agentId.replace(/\.job-.*$/, '')}.job-${runId}`,
        instructions,
        message,
        history: '',
        crew: [],
        director: false,
        background: true,
        only,
      },
      (e) => {
        if (e.kind === 'done') resolve()
        if (e.kind === 'error') reject(new Error(e.message))
      },
    )
  })
}
const judgeIn =
  (parent: Parent): Judge =>
  (instructions, message, { schema, take }, signal) =>
    someoneNew(
      parent,
      instructions,
      message,
      [
        {
          name: 'judge',
          description: 'Your verdicts. Call it once with all of them, or several times.',
          inputSchema: z.toJSONSchema(schema),
          run: async (raw) => {
            try {
              return { text: take(raw) }
            } catch (error) {
              return { text: error instanceof Error ? error.message : String(error), error: true }
            }
          },
        },
      ],
      signal,
    )
// What the user has to decide, drawn; null when nobody could draw it in ten minutes, and the words have to do.
async function drawnFor(run: AgentRun, studio: Studio, title: string, left: Fault[], given: string, signal?: AbortSignal): Promise<Point[] | null> {
  let points: Point[] | null = null
  const tools = drawingTools(
    run.cwd,
    studio,
    left.length,
    (p) => isPicture(run.cwd, p),
    (shown) => (points = shown),
  )
  const late = AbortSignal.timeout(600_000)
  await someoneNew(run, DRAWS, drawingMessage(title, left, given), tools, signal ? AbortSignal.any([signal, late]) : late).catch(() => undefined)
  signal?.throwIfAborted()
  return points
}
// A picture of the project, inside its folder.
const isPicture = (root: string, path: string): boolean =>
  mediaOf(path) === 'image' && !relative(root, resolve(root, path)).startsWith('..') && existsSync(join(root, path))
// A job runs as a session of its own with the agent's role.
function startBackground(parent: AgentRun, title: string, brief: string, emit: (event: AgentEvent) => void): void {
  inBackground(
    parent,
    title,
    (jobId) =>
      new Promise<string>((resolve, reject) => {
        jobs.set(jobId, { projectId: parent.projectId, agentId: parent.agentId, title })
        let said = ''
        let tool: AgentTool | null = null
        const progress = (): void => {
          const last = said.trim().split(/\n+/).pop() ?? ''
          emit({ runId: jobId, kind: 'backgroundProgress', projectId: parent.projectId, said: last.length > 200 ? `${last.slice(0, 200)}…` : last, tool })
        }
        void runAgent(
          {
            ...parent,
            runId: jobId,
            agentId: `${parent.agentId}.job-${jobId}`,
            instructions: `${parent.instructions}\n\n${BACKGROUND_NOTE}`,
            message: brief,
            history: '',
            background: true,
          },
          (e) => {
            if (e.kind === 'delta') {
              said += e.text
              if (e.text.includes('\n') || /[。.!?！？]$/.test(e.text)) progress()
            }
            if (e.kind === 'tool') {
              tool = e.tool
              progress()
            }
            // What the director writes into the film is there whoever wrote it, and a card is for the user.
            if (e.kind === 'plan' || e.kind === 'ask') emit(e)
            if (e.kind === 'done') resolve(e.text)
            if (e.kind === 'error') reject(new Error(e.message))
          },
        )
      }).finally(() => jobs.delete(jobId)),
    emit,
    { keep: { cwd: parent.cwd, asked: brief, reportTo: parent.reportTo } },
  )
}
