import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { AskUserSchema } from '../shared/ask-user.js'
import { mediaOf } from '../shared/made-files.js'
import {
  TOOLS_BRIDGE,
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
  TableSchema,
  PLAN_TOOL,
  PlanSchema,
  forgetRun,
  toolsAddress,
  type Answer,
  type AskUser,
  type Tool,
} from './agent-tools.js'
import { acpStatus, connect, installAgent, forgetReady, needsSignIn, opened, signIn, type Preparing } from './acp-agents.js'
import { claudeLimits, codexLimits } from './agent-limits.js'
import { env, GROUP, lines, rpc, RpcError, run, stopper } from './agent-process.js'
import { programOf, type AgentStatus, type Program } from '../shared/agents.js'
import { WEB_TOOLS } from './web.js'
import { affectedBy, filmNotJudged, filmTools, lookAtMade, notHeldYet, restingOn, type Studio } from './film-tools.js'
import { noteMaker } from './made-by.js'
import { whileSending } from './asked-once.js'
import { keepJob, keptJobs, type KeptJob } from './kept-jobs.js'
import type { Judge } from './judging.js'
import type { Stage } from '../shared/review.js'
import { planIn, planOf, reviewLook, reviewPlan, reviewScript, wrongWith } from './film-review.js'
import { baseOf, fileOf, picturesOf, readLibrary } from '../shared/workspace/pictures.js'
import { statesProblem, unreadIn, type Breakdown } from '../shared/workspace/breakdown.js'
import { writeProjectRules } from './project-rules.js'
import { beingJudged, filesIn, setWaiting, submitTask, waitForTask, waitingTasks, type WaitingTask } from './gateway.js'
import type { CrewMember, GenerationRequest, Step, Task } from '../shared/workspace/records.js'
import { loadProjectWorker, loadRecords } from './chat-log.js'
import { acpTally, claudeTally, codexTally, recordSpending, type Tally } from './spending.js'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'

// The coding agents ForeLens drives, all of them the user's own: Claude Code and Codex, which it speaks to directly, and
// the agents of the Agent Client Protocol registry (acp-agents.ts). ForeLens never handles their credentials.
const MAKERS = ['claude', 'codex'] as const
type MakerProgram = (typeof MAKERS)[number]
const isMaker = (program: Program): program is MakerProgram => (MAKERS as readonly string[]).includes(program)
// What a run reports: reply text as it streams, then the whole reply, or why it failed.
// The scenes a generation is for, so that the window shows it there while it runs; `scene`: whose finished version it is.
type JobFor = { scene?: string; scenes: string[] }
export type AgentEvent =
  | { runId: string; kind: 'delta'; text: string }
  | { runId: string; kind: 'done'; text: string }
  | { runId: string; kind: 'error'; message: string }
  | { runId: string; kind: 'ask'; callId: string; card: AskUser }
  | { runId: string; kind: 'thinking'; text: string }
  | { runId: string; kind: 'tool'; tool: AgentTool | null }
  // The agent has read the first of the messages said to it in the middle of its turn that it had not read yet.
  | { runId: string; kind: 'heard' }
  // The director handed work to an agent of the crew.
  | { runId: string; kind: 'assign'; agent: string; title: string; task: string }
  // The project's director took agents into the crew, or let some go, by id.
  | { runId: string; kind: 'crew'; add: CrewMember[]; remove: string[] }
  // An agent stopped work, by task id, as the user asked it to.
  | { runId: string; kind: 'stopWork'; taskIds: string[] }
  // The director wrote the film's task table.
  | { runId: string; kind: 'steps'; steps: Step[] }
  // The director wrote the film's plan, script and shots.
  | { runId: string; kind: 'plan'; projectId: string; plan: Breakdown }
  // A job an agent started in the background, as it starts and ends; the run that started it may be over by then.
  // `reportTo`: for a generation, who handed out the work it belongs to, or null. `cut`: ForeLens was closed before it was over.
  | {
      runId: string
      kind: 'background'
      projectId: string
      agentId: string
      title: string
      state: 'started' | 'done' | 'failed' | 'stopped' | 'cut'
      report: string
      reportTo?: Task['reportTo'] | null
      for?: JobFor
    }
  // What a background job is doing now: the last thing its worker said, and the tool it is using.
  | { runId: string; kind: 'backgroundProgress'; projectId: string; said: string; tool: AgentTool | null }

const preparing = new Map<Program, Preparing & { step: 'install' | 'login'; done: Promise<void> }>()

const maker = { methods: [], problem: null, model: null, outdated: false, terminal: false }
export async function agentStatus(program: Program): Promise<AgentStatus> {
  const now = preparing.get(program)
  const doing = { busy: now?.step ?? null, percent: now?.percent ?? null }
  // An agent being installed or signed in to is not disturbed by a look at it.
  if (!isMaker(program)) return { ...(now ? { installed: now.step === 'login', loggedIn: false, ...maker } : await acpStatus(program)), ...doing }
  const rest = { ...doing, ...maker }
  if (program === 'claude') {
    const r = await run('claude', ['auth', 'status'])
    if (!r.ok && !r.out.includes('loggedIn')) return { installed: (await run('claude', ['--version'])).ok, loggedIn: false, ...rest }
    return { installed: true, loggedIn: /"loggedIn":\s*true/.test(r.out), ...rest }
  }
  if (!(await run('codex', ['--version'])).ok) return { installed: false, loggedIn: false, ...rest }
  return { installed: true, loggedIn: await codexReady(), ...rest }
}

// Codex can work when it is signed in, and when its own configuration points it at a provider with a key of the user's.
async function codexReady(): Promise<boolean> {
  const child = spawn('codex', ['app-server'], { cwd: homedir(), env: env(), stdio: ['pipe', 'pipe', 'pipe'] })
  const late = setTimeout(() => child.kill(), 15_000)
  try {
    const io = rpc(child, { notification: () => undefined })
    await io.request('initialize', { clientInfo: { name: 'forelens', title: 'ForeLens', version: '0.0.0' }, capabilities: null })
    io.notify('initialized')
    const account = await io.request('account/read', {})
    return account['account'] != null || account['requiresOpenaiAuth'] === false
  } catch {
    return false
  } finally {
    clearTimeout(late)
    child.kill()
  }
}

// Each maker's own installer, which puts the program in the user's home folder and needs no administrator, and its own
// sign-in, which opens the user's browser.
const INSTALLERS: Record<MakerProgram, string> = { claude: 'https://claude.ai/install.sh', codex: 'https://chatgpt.com/codex/install.sh' }
const LOGIN: Record<MakerProgram, string[]> = { claude: ['auth', 'login'], codex: ['login'] }
const LOGIN_MS = 10 * 60_000

// Installs an agent or signs in to it; asked again while it is at it, waits for the same one.
export function prepareProgram(program: Program, step: 'install' | 'login', method?: string): Promise<void> {
  const already = preparing.get(program)
  if (already) return already.done
  const by: Preparing = { percent: null, stop: new AbortController() }
  // A sign-in nobody finishes in the browser waits for ever.
  const limit = step === 'login' ? setTimeout(() => by.stop.abort(new Error('nobody finished the sign-in')), LOGIN_MS) : undefined
  const work = isMaker(program) ? withMaker(program, step, by) : step === 'install' ? installAgent(program, by) : signIn(program, method, by)
  const done = work.finally(() => {
    clearTimeout(limit)
    preparing.delete(program)
  })
  preparing.set(program, Object.assign(by, { step, done }))
  return done
}

function withMaker(program: MakerProgram, step: 'install' | 'login', by: Preparing): Promise<void> {
  const [cmd, args]: [string, string[]] =
    step === 'install' ? ['bash', ['-c', `set -o pipefail; curl -fsSL ${INSTALLERS[program]} | bash`]] : [program, LOGIN[program]]
  const child = spawn(cmd, args, { cwd: homedir(), env: { ...env(), CODEX_NON_INTERACTIVE: '1' }, stdio: ['ignore', 'pipe', 'pipe'], ...GROUP })
  by.stop.signal.addEventListener('abort', stopper(child))
  return new Promise<void>((resolve, reject) => {
    let out = ''
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk: Buffer) => (out = (out + chunk.toString('utf8')).slice(-600)))
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(out.trim() || `exited with ${code}`))))
  })
}

// The folder an agent works in for a project kept in memory: one per project under the projects folder.
export function agentWorkdir(projectsDir: string, projectId: string): string {
  const dir = join(projectsDir, '.forelens-agents', projectId)
  mkdirSync(dir, { recursive: true })
  return dir
}

// `say` gives the agent a message in the middle of its turn, which it reads at its next step (`heard`); resolves to
// whether it was taken.
const running = new Map<string, { kill(): void; say?(text: string): Promise<boolean> }>()

// Each agent of a project keeps one session of its program, resumed on every message, so it remembers the
// conversation itself. The session id is kept in the agent's working folder.
const sessionFile = (cwd: string, agentId: string): string => join(cwd, '.forelens', 'agents', `${agentId}.json`)
function loadSession(cwd: string, agentId: string, program: Program): string | null {
  try {
    const saved = JSON.parse(readFileSync(sessionFile(cwd, agentId), 'utf8')) as { program?: string; sessionId?: string }
    return saved.program === program && typeof saved.sessionId === 'string' ? saved.sessionId : null
  } catch {
    return null
  }
}
function saveSession(cwd: string, agentId: string, program: Program, sessionId: string): void {
  mkdirSync(join(cwd, '.forelens', 'agents'), { recursive: true })
  writeFileSync(sessionFile(cwd, agentId), JSON.stringify({ program, sessionId }))
}

export interface AgentRun {
  runId: string
  program: Program
  cwd: string
  agentId: string
  // Who the agent is and how it answers; given with every turn as its system or developer instructions.
  instructions: string
  // What the user just said, with the files they gave.
  message: string
  // The agent's earlier conversation in this project as the chat shows it, given to a program that has no session for
  // it yet (the project switched programs), so the new session starts from it.
  history: string
  // Where the run's program reaches ForeLens's tools over MCP; set when the run starts.
  tools?: string
  // Their names, by which an agent of the registry shows them, whatever it puts around them.
  toolNames?: string[]
  projectId: string
  // The project's agents, in the order of the rail; the director can hand work to them, and the one director, which the
  // project started with, takes agents in and lets them go.
  crew: CrewMember[]
  director: boolean
  // A job started with run_in_background: it has nobody to ask and hands out no work.
  background?: boolean
  // The only tools of a run, in place of those of the crew: for someone who is asked one question.
  only?: Tool[]
  // Who handed out the work this turn is for, when somebody did.
  reportTo?: Task['reportTo']
  // A text of the interface, in the user's language.
  text(key: string, values?: Record<string, string | number>): string
  // The open project's scenes, the window and the gateway, for the agents that shoot and make.
  studio?: Studio
}

// What the director has of the film tools.
const DIRECTORS = ['check_scene', 'review_film', 'accept_result', 'photograph_page', 'trace']
const BACKGROUND_NOTE =
  'You are now a background worker for this agent. Do the job in the brief completely, without asking the user anything, then reply with a short report: what you made or changed, where, and anything left open.'

// Runs one turn of an agent, streaming its reply text, then the whole reply or an error.
// The cards an agent is waiting at, by call id. Whether it still was says if the answer reached it.
const asking = new Map<string, { runId: string; signal: AbortSignal | undefined; answer(answers: Answer): void }>()
export function answerAsk(callId: string, answers: Answer): boolean {
  const card = asking.get(callId)
  asking.delete(callId)
  // What goes on after its turn still waits for its card.
  if (!card || (card.signal ? card.signal.aborted : !running.has(card.runId))) return false
  card.answer(answers)
  return true
}

export async function runAgent(run: AgentRun, emit: (event: AgentEvent) => void): Promise<void> {
  // The user can stop a turn before its program is there.
  let stopped = false
  running.set(run.runId, { kill: () => (stopped = true) })
  writeProjectRules(run.cwd)
  const ask = (card: AskUser, signal?: AbortSignal): Promise<Answer> => {
    const callId = randomUUID()
    emit({ runId: run.runId, kind: 'ask', callId, card })
    signal?.addEventListener('abort', () => asking.delete(callId))
    return new Promise<Answer>((answer) => asking.set(callId, { runId: run.runId, signal, answer }))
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
    return generateNow(project, key, { ...card, callId }, generation, run.studio!)
  }
  // Changed by the director as the turn goes on, so that an agent just taken in can be given work.
  let crew = run.crew
  const names = (): string[] => crew.map((a) => a.name)
  const lead = crew.find((a) => a.template === 'director')
  // One card after the other, when several scenes are judged at once.
  let before: Promise<unknown> = Promise.resolve()
  const askWhetherGoodEnough: NonNullable<Judge['user']> = ({ stage, title, left }, signal) => {
    const [goOn, again] = [run.text('review.ask.goOn'), run.text('review.ask.again')]
    const card: AskUser = {
      questions: [
        {
          header: run.text('review.ask.header'),
          question: run.text('review.ask.question', { what: [title, run.text(`review.stage.${stage}`)].filter(Boolean).join(' · ').slice(0, 80) }),
          detail: left
            .map((f) => `- **${run.text(`review.weight.${f.weight ?? 'major'}`)}** ${[f.noticed, f.mend].filter(Boolean).join(' ')}`)
            .join('\n')
            .slice(0, 12_000),
          multiSelect: false,
          options: [...(left.some((f) => f.weight === 'severe') ? [] : [{ label: goOn }]), { label: again }],
        },
      ],
    }
    const answered = before.then(async () => {
      const [answer] = await ask(card, signal)
      return { goOn: !answer?.other && !!answer?.selected.includes(goOn), said: answer?.other ?? '' }
    })
    before = answered.catch(() => undefined)
    return answered
  }
  // The user is asked in the chat of a turn; what goes on after it reports instead.
  const judge = Object.defineProperty(judgeIn(run), 'user', { get: () => (run.background || !running.has(run.runId) ? undefined : askWhetherGoodEnough) })
  const tools: Tool[] = run.only ?? [
    ...(run.background
      ? []
      : [
          {
            ...ASK_USER_TOOL,
            run: async (raw: unknown, signal: AbortSignal) => {
              const card = AskUserSchema.safeParse(raw)
              if (!card.success) return { text: z.prettifyError(card.error), error: true }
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
                  line: `${crew.find((a) => a.id === k.agentId)?.name ?? k.agentId}, ${k.status === 'queued' ? 'waiting' : 'going on'}: ${k.content.slice(0, 160)}`,
                })),
                ...own.map(([id, job]) => ({ id, line: `${crew.find((a) => a.id === job.agentId)?.name ?? job.agentId}, in the background: ${job.title}` })),
              ]
              const now = list.map((x) => `- ${x.id}: ${x.line}`).join('\n') || 'Nothing is going on or waiting.'
              if (args.data.ids.length === 0) return { text: now }
              const strange = args.data.ids.filter((id) => !list.some((x) => x.id === id))
              if (strange.length > 0) return { text: `There is no such work now: ${strange.join(', ')}. What there is:\n${now}`, error: true }
              const taskIds = args.data.ids.filter((id) => !jobs.has(id))
              if (taskIds.length > 0) emit({ runId: run.runId, kind: 'stopWork', taskIds })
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
              const args = PlanSchema.safeParse(raw)
              if (!args.success) return { text: z.prettifyError(args.error), error: true }
              const { plan, meant } = args.data
              const unread = unreadIn((raw as { plan: unknown }).plan, plan)
              if (unread.length > 0)
                return {
                  text: `Nothing was written. These stand where nothing reads them, or in another shape: ${unread.join(', ')}. Each shot has its own "acting": [{"name", "does", "feels"}].`,
                  error: true,
                }
              if (plan.original && (relative(run.cwd, resolve(run.cwd, plan.original)).startsWith('..') || !existsSync(resolve(run.cwd, plan.original))))
                return {
                  text: `Nothing was written. There is no file ${plan.original} in the project: write the original into assets/originals first.`,
                  error: true,
                }
              if (plan.scenes.length === 0) {
                if (!plan.original) return { text: 'Nothing was written: there are no scenes in it.', error: true }
                emit({ runId: run.runId, kind: 'plan', projectId: run.projectId, plan })
                return { text: 'The original is in its place in the project, and the user can read it there. Nothing else of the film was changed.' }
              }
              const silent = plan.scenes.flatMap((s) => s.shots.flatMap((shot, i) => (shot.acting ? [] : [`${s.title}, shot ${i + 1}`])))
              if (silent.length > 0)
                return {
                  text: `Nothing was written. "acting" is missing in: ${silent.join('; ')}. It names everyone seen or heard in the shot with what they do and feel, and is empty when nobody is.`,
                  error: true,
                }
              const unsaid = plan.scenes.filter((s) => !s.states).map((s) => s.title)
              if (unsaid.length > 0)
                return {
                  text: `Nothing was written. "states" is missing in: ${unsaid.join('; ')}. It names every character, place and thing that looks otherwise in the scene than on their base picture, as [{"name", "state", "changes", "stays", "of", "shots", "pictured"}], and is empty when all look as on it.`,
                  error: true,
                }
              const unclear = statesProblem(plan)
              if (unclear) return { text: `Nothing was written. ${unclear}`, error: true }
              const now = planIn(loadRecords(run.cwd))
              const given = planOf(plan)
              const library = readLibrary(loadRecords(run.cwd))
              const pictureOf = (name: string): string | undefined =>
                baseOf(library, name) ??
                picturesOf(library, name)
                  .map((a) => fileOf(a.url!))
                  .at(-1)
              const whole = {
                ...given,
                shared: given.shared.map((x) => ({ ...x, picture: pictureOf(x.name) })),
                style: given.style || now.style,
                music: given.music || now.music,
                scenes: given.scenes.map((s) => {
                  const same = now.scenes.find((x) => x.title === s.title)
                  return { ...s, light: s.light || (same?.light ?? ''), music: s.music || (same?.music ?? ''), place: s.place || (same?.place ?? '') }
                }),
              }
              // One stage after the other: nobody plans the look of a script that does not work, or shots in a look that is not settled.
              const small: string[] = []
              for (const [stage, review] of [
                ['the script', reviewScript],
                ['the look and sound of the film', reviewLook],
                ['the shots', reviewPlan],
              ] as const) {
                const { open, left } = await review(run.cwd, whole, judge, meant, signal)
                if (open)
                  return {
                    text: `Nothing was written yet. Somebody who did not write it judged ${stage} and found:\n${open}\nSettle each in the words themselves and call write_plan again${stage === 'the shots' ? '' : '; what comes after it is judged once this holds'}. What only the user can decide, or what goes against something they asked for, you ask them.`,
                  }
                if (left) small.push(left)
              }
              emit({ runId: run.runId, kind: 'plan', projectId: run.projectId, plan })
              const rests = restingOn(run.cwd, now, whole)
              return {
                text: `It is in the project, and the user can read it there.${small.length > 0 ? ` Noted, for when you next change it and not before; nothing waits for it:\n${small.join('\n')}` : ' Nothing in it is open.'}${rests ? `\n\n${rests}` : ''}`,
              }
            },
          },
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
            run: async (raw: unknown) => {
              const args = TableSchema.safeParse(raw)
              if (!args.success) return { text: z.prettifyError(args.error), error: true }
              const stranger = args.data.rows.find((r) => r.who && !names().includes(r.who))
              if (stranger) return { text: `There is no agent named ${stranger.who}. The crew: ${names().join(', ')}.`, error: true }
              const missing = args.data.rows
                .flatMap((r) => r.files ?? [])
                .find((f) => isAbsolute(f) || relative(run.cwd, join(run.cwd, f)).startsWith('..') || !existsSync(join(run.cwd, f)))
              if (missing) return { text: `There is no file ${missing} in the project folder; name it by its path in it.`, error: true }
              // The user judges what is made by looking at it and pinning notes on it, and is never kept waiting with it.
              const waits = args.data.rows.find((r) => r.state === 'awaiting_user' && r.files?.some(mediaOf))
              if (waits)
                return {
                  text: `"${waits.title}" does not wait for the user: only the script, the film's plan and, at the end, the whole film do. They see what is made in ForeLens and pin notes on it. When it is right by your own look, mark it done and go on at once with what comes next; when not, send it back.`,
                  error: true,
                }
              const unheld =
                run.studio &&
                args.data.rows
                  .filter((r) => r.state === 'done')
                  .flatMap((r) => r.files ?? [])
                  .flatMap((f) => notHeldYet(run.studio!, run.cwd, f.replace(/^\.\//, '')) ?? [])[0]
              if (unheld) return { text: unheld, error: true }
              const early = args.data.rows.find((r) => r.state === 'done' && r.files?.some((f) => beingJudged(run.cwd).includes(f.replace(/^\.\//, ''))))
              if (early)
                return {
                  text: `"${early.title}" is not done yet: somebody who did not make it is still looking at it. Their report comes by itself; go on with something else until then.`,
                  error: true,
                }
              const faulty = args.data.rows
                .filter((r) => r.state === 'done')
                .flatMap((r) => (r.files ?? []).map((f) => [r.title, f.replace(/^\.\//, '')] as const))
                .find(([, f]) => wrongWith(run.cwd, f))
              if (faulty)
                return {
                  text: `"${faulty[0]}" is not done: somebody who did not make ${faulty[1]} found it wrong:\n${wrongWith(run.cwd, faulty[1])}\nHave it mended and made again. When the user has said that it is good as it is, put that down with accept_result first.`,
                  error: true,
                }
              const unseen = args.data.rows.every((r) => r.state === 'done') ? filmNotJudged(run.cwd) : null
              if (unseen) return { text: unseen, error: true }
              emit({ runId: run.runId, kind: 'steps', steps: args.data.rows })
              return { text: 'The user sees the table now.' }
            },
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
      ? filmTools(run.cwd, run.studio, run.agentId, judge, run.background ? undefined : { submit }).filter((t) => !run.director || DIRECTORS.includes(t.name))
      : []),
    // Whether a program can search by itself depends on the account or key the user gave it.
    ...WEB_TOOLS,
  ]
  run = { ...run, tools: await toolsAddress(run.runId, run.only ? tools : tools.map((t) => outlasting(run, t, emit))), toolNames: tools.map((t) => t.name) }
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
  const start = (isNew: boolean): string =>
    `${isNew && run.history ? `Earlier conversation in this project, held in another session:\n\n${run.history}\n\nCarry on from there. Now:\n\n` : ''}${run.message}\n\n${inProject}`
  if (run.program === 'claude') runClaude({ ...run, message: start(fresh) }, emit)
  else if (run.program === 'codex') runCodex({ ...run, message: start(fresh) }, emit)
  else runAcp(run, start, run.background ? null : ask, emit)
}

// Work that goes on after the run that started it: its report goes back to the agent as a message. `keep`: what the
// project keeps of it until it is over, for work that nothing else takes up again.
const going = new Set<string>()
const stoppedJobs = new Set<string>()
let quitting = false
function inBackground(
  parent: Pick<AgentRun, 'projectId' | 'agentId'>,
  title: string,
  work: (jobId: string) => Promise<string>,
  emit: (event: AgentEvent) => void,
  {
    jobId = randomUUID(),
    reportTo,
    made,
    keep,
  }: {
    jobId?: string
    reportTo?: Task['reportTo'] | null | undefined
    made?: JobFor | undefined
    keep?: { cwd: string; asked?: string | undefined; reportTo: Task['reportTo'] }
  },
): void {
  // What a job starts belongs to the agent whose job it is.
  const agentId = parent.agentId.replace(/\.job-.*$/, '')
  const job: KeptJob = { id: jobId, agentId, title, ...(keep?.asked ? { asked: keep.asked } : {}), ...(keep?.reportTo ? { reportTo: keep.reportTo } : {}) }
  const report = (state: 'started' | 'done' | 'failed' | 'stopped', text: string): void => {
    // Work cut off by quitting is not over.
    if (quitting) return
    if (state === 'started') going.add(jobId)
    else going.delete(jobId)
    if (keep) keepJob(keep.cwd, job, state === 'started')
    emit({
      runId: jobId,
      kind: 'background',
      projectId: parent.projectId,
      agentId,
      title,
      state,
      report: text,
      ...(reportTo === undefined ? {} : { reportTo }),
      ...(made ? { for: made } : {}),
    })
  }
  report('started', '')
  work(jobId).then(
    (text) => report('done', text),
    (error: unknown) => (stoppedJobs.delete(jobId) ? report('stopped', '') : report('failed', error instanceof Error ? error.message : String(error))),
  )
}
// Work that was cut off when ForeLens was closed goes back to its agent, who sees what of it is there and does the rest.
// A generation already at the gateway is followed there instead.
export function handBackJobs(run: Project, text: Studio['text'], emit: (event: AgentEvent) => void): void {
  const followed = new Set(waitingTasks(run.cwd).map((w) => w.job))
  for (const job of keptJobs(run.cwd)) {
    if (going.has(job.id)) continue
    keepJob(run.cwd, job, false)
    if (followed.has(job.id)) continue
    const event = {
      runId: job.id,
      kind: 'background' as const,
      projectId: run.projectId,
      agentId: job.agentId,
      title: job.title,
      reportTo: job.reportTo ?? null,
    }
    emit({ ...event, state: 'started', report: '' })
    emit({ ...event, state: 'cut', report: text('agent.cutReport', { title: job.title, asked: job.asked ?? '' }).trim() })
  }
}

type Project = Pick<AgentRun, 'cwd' | 'projectId'>
const following = new Set<string>()

// Waits for a generation at the gateway, also when ForeLens is closed before it ends: the project keeps the task until
// its result is in and somebody who did not make it has looked at it, and opening the project again goes on from there.
async function follow(run: Project, key: string, task: WaitingTask, studio: Studio): Promise<string> {
  following.add(task.id)
  setWaiting(run.cwd, task, true)
  try {
    const got = task.got ?? (await fetched(run, key, task, studio))
    setWaiting(run.cwd, { ...task, got }, true)
    return await lookedAt(run, key, task, studio, got)
  } finally {
    following.delete(task.id)
    setWaiting(run.cwd, task, false)
  }
}
async function lookedAt(run: Project, key: string, task: WaitingTask, studio: Studio, { report, files }: { report: string; files: string[] }): Promise<string> {
  // Judged by the one who does the project's work, who can be another than when it was asked for.
  const worker = loadProjectWorker(run.cwd)
  const looked =
    worker && task.prompt
      ? await lookAtMade(
          run.cwd,
          studio,
          judgeIn({ ...run, program: programOf(worker), agentId: task.agentId, text: studio.text }),
          { title: task.title, prompt: task.prompt, from: task.from ?? [], scenes: madeFor(task).scenes, scene: task.scene, shows: task.shows },
          files,
          { key, agentId: task.agentId },
        )
      : ''
  // Whoever mends it is told at once where the fault can have come in, and what else rests on that.
  const affected = looked ? affectedBy(run.cwd, files) : ''
  return looked ? `${report}\n\n${looked}${affected ? `\n\n${affected}` : ''}` : report
}
async function fetched(run: Project, key: string, task: WaitingTask, studio: Studio): Promise<{ report: string; files: string[] }> {
  try {
    const { report, files, sample } = await waitForTask(run.cwd, key, task, studio.text)
    for (const file of files) {
      noteMaker(run.cwd, file, task.agentId, task.from, sample)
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
const madeFor = ({ scene, scenes }: { scene?: string | undefined; scenes?: string[] | undefined }): JobFor => ({
  ...(scene ? { scene } : {}),
  scenes: [...new Set([...(scene ? [scene] : []), ...(scenes ?? [])])],
})
export function followTask(run: Project, key: string, task: WaitingTask, studio: Studio, emit: (event: AgentEvent) => void): void {
  if (following.has(task.id)) return
  inBackground({ projectId: run.projectId, agentId: task.agentId }, task.title, () => follow(run, key, task, studio), emit, {
    jobId: task.job ?? task.id,
    reportTo: task.reportTo ?? null,
    made: madeFor(task),
  })
}

// Submits a generation, whether or not the agent that asked for it is still at work. `reportTo`: who handed out the work
// it belongs to. `inTurn`: the agent asked for it just now, so the window counts it to the turn that is going on.
const askedIn = (input: unknown): string | undefined => z.object({ prompt: z.string() }).safeParse(input).data?.prompt
function submitGeneration(
  run: Project,
  key: string | null,
  card: { callId: string; agentId: string; reportTo?: Task['reportTo']; inTurn?: true },
  generation: GenerationRequest,
  studio: Studio,
  emit: (event: AgentEvent) => void,
): void {
  inBackground({ projectId: run.projectId, agentId: card.agentId }, generation.title, () => generateNow(run, key, card, generation, studio), emit, {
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
  { title, model, input, scene, shows, state, scenes }: GenerationRequest,
  studio: Studio,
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
      ...(scenes ? { scenes } : {}),
      ...(card.reportTo ? { reportTo: card.reportTo } : {}),
    },
    studio,
  )
}

// Someone new, of the same program, who is told only what they are to judge and has only the tool to answer with.
const judgeIn =
  (parent: Pick<AgentRun, 'cwd' | 'projectId' | 'program' | 'agentId' | 'text'>): Judge =>
  (instructions, message, { schema, take }, signal) => {
    const runId = randomUUID()
    const answer: Tool = {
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
    }
    signal?.addEventListener('abort', () => stopAgent(runId))
    const { cwd, projectId, program, text } = parent
    return new Promise<void>((resolve, reject) => {
      void runAgent(
        {
          cwd,
          projectId,
          program,
          text,
          runId,
          agentId: `${parent.agentId.replace(/\.job-.*$/, '')}.job-${runId}`,
          instructions,
          message,
          history: '',
          crew: [],
          director: false,
          background: true,
          only: [answer],
        },
        (e) => {
          if (e.kind === 'done') resolve()
          if (e.kind === 'error') reject(new Error(e.message))
        },
      )
    })
  }

// The background jobs going on, by id.
const jobs = new Map<string, { projectId: string; agentId: string; title: string }>()

// Somebody judges in these, which takes minutes, and an agent can end its turn while they work: Codex lets go of a call
// that is slow and does not wait for it. What was asked for then goes on as a background job, and what the agent would
// have been answered comes to it as that job's report. Only the user, or an agent on their word, stops it.
const OUTLASTING: Record<string, Stage> = { generate: 'words', review_scene: 'white', review_film: 'film', write_plan: 'script' }
interface Call {
  stop: AbortController
  carryOn(): void
}
const calls = new Map<string, Set<Call>>()
export function outlasting(
  run: Pick<AgentRun, 'runId' | 'cwd' | 'projectId' | 'agentId' | 'reportTo' | 'text'>,
  tool: Tool,
  emit: (event: AgentEvent) => void,
): Tool {
  const stage = OUTLASTING[tool.name]
  if (!stage) return tool
  return {
    ...tool,
    run: (raw, signal) => {
      const stop = new AbortController()
      const work = tool.run(raw, stop.signal)
      let over = false
      const call: Call = {
        stop,
        carryOn: () => {
          if (over || stop.signal.aborted) return
          end()
          const { title, scene, scenes } = z
            .object({ title: z.string(), scene: z.string(), scenes: z.array(z.string()) })
            .partial()
            .catch({})
            .parse(raw)
          const job = { projectId: run.projectId, agentId: run.agentId.replace(/\.job-.*$/, ''), title: title ?? run.text(`review.stage.${stage}`) }
          const jobId = randomUUID()
          jobs.set(jobId, job)
          calls.set(jobId, new Set([call]))
          const answered = async (): Promise<string> => {
            try {
              const { text, error } = await work
              if (error) throw new Error(text)
              return text
            } finally {
              jobs.delete(jobId)
              calls.delete(jobId)
            }
          }
          inBackground(job, job.title, answered, emit, {
            jobId,
            reportTo: run.reportTo ?? null,
            made: stage === 'words' ? madeFor({ scene, scenes }) : undefined,
            keep: { cwd: run.cwd, asked: askedIn(z.object({ input: z.unknown() }).safeParse(raw).data?.input), reportTo: run.reportTo },
          })
        },
      }
      const end = (): void => {
        over = true
        calls.get(run.runId)?.delete(call)
      }
      calls.set(run.runId, (calls.get(run.runId) ?? new Set()).add(call))
      signal.addEventListener('abort', call.carryOn)
      return work.finally(end)
    },
  }
}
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
            // What the director writes into the film is there whoever wrote it.
            if (e.kind === 'plan') emit(e)
            if (e.kind === 'done') resolve(e.text)
            if (e.kind === 'error') reject(new Error(e.message))
          },
        )
      }).finally(() => jobs.delete(jobId)),
    emit,
    { keep: { cwd: parent.cwd, asked: brief, reportTo: parent.reportTo } },
  )
}

export function stopAgent(runId: string): void {
  if (going.has(runId)) stoppedJobs.add(runId)
  for (const { stop } of calls.get(runId) ?? []) stop.abort()
  running.get(runId)?.kill()
}

export const sayToAgent = async (runId: string, text: string): Promise<boolean> => (await running.get(runId)?.say?.(text)) ?? false

// The agents' programs are processes of their own and go on by themselves once the app is gone.
export function stopAgents(): void {
  quitting = true
  for (const { stop } of [...calls.values()].flatMap((c) => [...c])) stop.abort()
  for (const child of running.values()) child.kill()
  for (const { stop } of preparing.values()) stop.abort()
}

// Calls `done` once, whichever way the run ends, and keeps what the run used in the project.
function finisher(run: AgentRun, tally: Tally, emit: (event: AgentEvent) => void): (event: AgentEvent) => void {
  const { runId } = run
  let ended = false
  return (event) => {
    if (ended) return
    ended = true
    // Before the window hears that the turn is over, so that the work it belongs to is not taken for done.
    for (const { carryOn } of [...(calls.get(runId) ?? [])]) carryOn()
    calls.delete(runId)
    running.get(runId)?.kill()
    running.delete(runId)
    forgetRun(runId)
    emit(event)
    const tokens = tally.tokens()
    // A run that failed before it reached a model used nothing.
    if (!tokens && event.kind === 'error') return
    // A background job counts as its agent's.
    recordSpending(run.cwd, {
      kind: 'agent',
      id: runId,
      at: new Date().toISOString(),
      agentId: run.agentId.replace(/\.job-.*$/, ''),
      program: run.program,
      ...(tally.model ? { model: tally.model } : {}),
      tokens,
    })
  }
}

// What the agent's program is using now, in the kinds the chat names; any other tool goes by its own name.
export type AgentTool = 'command' | 'writeFile' | 'readFile' | 'web' | 'ask' | 'plan' | 'assign' | 'passOn' | 'crew' | 'background' | string
const CLAUDE_TOOLS: Record<string, AgentTool> = {
  Bash: 'command',
  Write: 'writeFile',
  Edit: 'writeFile',
  MultiEdit: 'writeFile',
  NotebookEdit: 'writeFile',
  Read: 'readFile',
  Glob: 'readFile',
  Grep: 'readFile',
  LS: 'readFile',
  WebSearch: 'web',
  WebFetch: 'web',
  TodoWrite: 'plan',
  mcp__forelens__ask_user: 'ask',
  mcp__forelens__assign_task: 'assign',
  mcp__forelens__ask_director: 'passOn',
  mcp__forelens__change_crew: 'crew',
  mcp__forelens__stop_work: 'stopWork',
  mcp__forelens__task_table: 'plan',
  mcp__forelens__write_plan: 'review',
  mcp__forelens__run_in_background: 'background',
  mcp__forelens__web_search: 'web',
  mcp__forelens__read_web_page: 'web',
  mcp__forelens__check_scene: 'check',
  mcp__forelens__review_scene: 'review',
  mcp__forelens__judge: 'review',
  mcp__forelens__review_film: 'review',
  mcp__forelens__accept_result: 'library',
  mcp__forelens__record_video: 'record',
  mcp__forelens__photograph_set: 'shoot',
  mcp__forelens__photograph_shot: 'shoot',
  mcp__forelens__take_frame: 'shoot',
  mcp__forelens__render_shot: 'render',
  mcp__forelens__generate: 'generate',
  mcp__forelens__library: 'library',
  mcp__forelens__take_from_library: 'library',
  mcp__forelens__add_to_library: 'library',
  mcp__forelens__place_real_video: 'place',
  mcp__forelens__take_sound: 'sound',
  mcp__forelens__list_models: 'guide',
  mcp__forelens__scene_format: 'guide',
}
const CODEX_ITEMS: Record<string, AgentTool> = { commandExecution: 'command', fileChange: 'writeFile', webSearch: 'web', plan: 'plan' }

function runClaude(run: AgentRun, emit: (event: AgentEvent) => void): void {
  const session = loadSession(run.cwd, run.agentId, 'claude')
  const mcp = JSON.stringify({ mcpServers: { forelens: { type: 'http', url: run.tools } } })
  const args = [
    '-p',
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--replay-user-messages',
    '--verbose',
    '--include-partial-messages',
    '--permission-mode',
    'acceptEdits',
    '--mcp-config',
    mcp,
    '--allowedTools',
    'mcp__forelens',
    '--append-system-prompt',
    run.instructions,
    '--settings',
    claudeLimits(),
    ...(session ? ['--resume', session] : []),
  ]
  // An answer can take as long as the user needs.
  const child = spawn('claude', args, {
    cwd: run.cwd,
    env: { ...env(), MCP_TOOL_TIMEOUT: String(24 * 3600 * 1000) },
    stdio: ['pipe', 'pipe', 'pipe'],
    ...GROUP,
  })
  child.stdin.on('error', () => undefined)
  // The messages said to it that it has not read yet, the turn's own first.
  const unread: string[] = []
  const say = (message: string): Promise<boolean> => {
    const uuid = randomUUID()
    unread.push(uuid)
    child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: message }, uuid }) + '\n')
    return Promise.resolve(child.stdin.writable)
  }
  running.set(run.runId, { kill: stopper(child), say })
  void say(run.message)
  const first = unread[0]
  const tally = claudeTally()
  const end = finisher(run, tally, emit)
  let text = ''
  let stderr = ''
  lines(child, (event) => {
    tally.read(event)
    if (event['type'] === 'system' && event['subtype'] === 'init' && typeof event['session_id'] === 'string')
      saveSession(run.cwd, run.agentId, 'claude', event['session_id'])
    if (event['type'] === 'stream_event') {
      const inner = event['event'] as {
        type?: string
        delta?: { type?: string; text?: string; thinking?: string }
        content_block?: { type?: string; name?: string }
      }
      if (inner.type === 'content_block_start')
        emit({
          runId: run.runId,
          kind: 'tool',
          tool: inner.content_block?.type === 'tool_use' ? (CLAUDE_TOOLS[inner.content_block.name ?? ''] ?? inner.content_block.name ?? null) : null,
        })
      if (inner.type === 'content_block_delta' && inner.delta?.type === 'thinking_delta' && inner.delta.thinking)
        emit({ runId: run.runId, kind: 'thinking', text: inner.delta.thinking })
      // A new text block after earlier text starts a new paragraph.
      if (inner.type === 'content_block_start' && inner.content_block?.type === 'text' && text) {
        text += '\n\n'
        emit({ runId: run.runId, kind: 'delta', text: '\n\n' })
      }
      if (inner.type === 'content_block_delta' && inner.delta?.type === 'text_delta' && inner.delta.text) {
        text += inner.delta.text
        emit({ runId: run.runId, kind: 'delta', text: inner.delta.text })
      }
    }
    if (event['type'] === 'user' && event['isReplay'] === true && unread.includes(event['uuid'] as string)) {
      unread.splice(unread.indexOf(event['uuid'] as string), 1)
      if (event['uuid'] !== first) emit({ runId: run.runId, kind: 'heard' })
    }
    // What was said while it wrote the end of its reply it reads right after.
    if (event['type'] === 'result' && (event['is_error'] === true || unread.length === 0))
      end(
        event['is_error'] === true
          ? { runId: run.runId, kind: 'error', message: String(event['result'] ?? 'error') }
          : { runId: run.runId, kind: 'done', text },
      )
  })
  child.stderr!.on('data', (chunk: Buffer) => {
    stderr = (stderr + chunk.toString('utf8')).slice(-2000)
  })
  child.on('error', (error) => end({ runId: run.runId, kind: 'error', message: error.message }))
  child.on('close', (code) =>
    end(code === 0 ? { runId: run.runId, kind: 'done', text } : { runId: run.runId, kind: 'error', message: stderr.trim() || `exited with ${code}` }),
  )
}

// Codex streams through its app server (JSON-RPC over stdio): start or resume the agent's thread, start a turn, read
// the agent message deltas until the turn completes.
function runCodex(run: AgentRun, emit: (event: AgentEvent) => void): void {
  const child = spawn(
    'codex',
    [
      'app-server',
      '-c',
      `mcp_servers.forelens.url="${run.tools}"`,
      '-c',
      'mcp_servers.forelens.tool_timeout_sec=86400',
      '-c',
      'mcp_servers.forelens.default_tools_approval_mode="approve"',
      ...codexLimits(run.cwd),
    ],
    { cwd: run.cwd, env: env(), stdio: ['pipe', 'pipe', 'pipe'], ...GROUP },
  )
  let threadId = ''
  let turnId = ''
  let read = 0
  running.set(run.runId, {
    kill: stopper(child),
    say: (message) =>
      io.request('turn/steer', { threadId, expectedTurnId: turnId, input: [{ type: 'text', text: message, text_elements: [] }] }).then(
        () => true,
        () => false,
      ),
  })
  const tally = codexTally()
  const end = finisher(run, tally, emit)
  let text = ''
  const io = rpc(child, {
    notification: (method, params) => {
      if (method === 'thread/tokenUsage/updated') tally.read(params)
      if (method === 'turn/started') {
        turnId = String((params['turn'] as { id?: string } | undefined)?.id)
        tally.turn(turnId)
      }
      if (method === 'item/agentMessage/delta' && typeof params['delta'] === 'string') {
        text += params['delta']
        emit({ runId: run.runId, kind: 'delta', text: params['delta'] })
      }
      if ((method === 'item/reasoning/summaryTextDelta' || method === 'item/reasoning/textDelta') && typeof params['delta'] === 'string')
        emit({ runId: run.runId, kind: 'thinking', text: params['delta'] })
      const item = params['item'] as { type?: string; tool?: string; server?: string } | undefined
      // The first is the turn's own.
      if (method === 'item/started' && item?.type === 'userMessage' && read++ > 0) emit({ runId: run.runId, kind: 'heard' })
      // Each agent message of a turn is its own paragraph, as the text blocks of a Claude reply are.
      if (method === 'item/started' && item?.type === 'agentMessage' && text !== '' && !text.endsWith('\n\n')) {
        text += '\n\n'
        emit({ runId: run.runId, kind: 'delta', text: '\n\n' })
      }
      if (method === 'item/started' && item?.type) {
        const tool =
          item.type === 'mcpToolCall'
            ? item.server === 'forelens'
              ? (CLAUDE_TOOLS[`mcp__forelens__${item.tool ?? ''}`] ?? item.tool ?? null)
              : (item.tool ?? null)
            : (CODEX_ITEMS[item.type] ?? null)
        if (tool) emit({ runId: run.runId, kind: 'tool', tool })
      }
      if (method === 'item/completed' && item?.type && item.type !== 'reasoning' && item.type !== 'agentMessage')
        emit({ runId: run.runId, kind: 'tool', tool: null })
      // An error Codex goes on to try again is not the end of the turn.
      if (method === 'error' && params['willRetry'] !== true)
        end({ runId: run.runId, kind: 'error', message: (params['error'] as { message?: string } | undefined)?.message ?? JSON.stringify(params) })
      if (method === 'turn/completed') {
        const turn = params['turn'] as { status?: string; error?: { message?: string } | null } | undefined
        end(
          turn?.status === 'failed'
            ? { runId: run.runId, kind: 'error', message: turn.error?.message ?? 'the turn failed' }
            : { runId: run.runId, kind: 'done', text },
        )
      }
    },
  })
  child.on('error', (error) => end({ runId: run.runId, kind: 'error', message: error.message }))
  child.on('close', (code) => end({ runId: run.runId, kind: 'error', message: `codex app-server exited with ${code}` }))
  void (async () => {
    await io.request('initialize', { clientInfo: { name: 'forelens', title: 'ForeLens', version: '0.0.0' }, capabilities: null })
    io.notify('initialized')
    const saved = loadSession(run.cwd, run.agentId, run.program)
    const options = { cwd: run.cwd, approvalPolicy: 'never', developerInstructions: run.instructions }
    const opened = saved
      ? await io.request('thread/resume', { threadId: saved, ...options }).catch(() => io.request('thread/start', options))
      : await io.request('thread/start', options)
    threadId = (opened['thread'] as { id: string }).id
    if (typeof opened['model'] === 'string') tally.model = opened['model']
    saveSession(run.cwd, run.agentId, run.program, threadId)
    await io.request('turn/start', { threadId, input: [{ type: 'text', text: run.message, text_elements: [] }] })
  })().catch((error: unknown) => end({ runId: run.runId, kind: 'error', message: error instanceof Error ? error.message : String(error) }))
}

const ACP_KINDS: Record<string, AgentTool> = {
  execute: 'command',
  edit: 'writeFile',
  delete: 'writeFile',
  move: 'writeFile',
  read: 'readFile',
  search: 'readFile',
  fetch: 'web',
}
interface AcpTool {
  toolCallId?: string
  title?: string
  kind?: string | null
  locations?: { path: string }[] | null
  rawInput?: unknown
  _meta?: unknown
}

// An agent of the registry, over the Agent Client Protocol: open or take up the agent's session, send the turn, and
// read what it says and does until it answers that the turn is over.
async function runAcp(
  run: AgentRun,
  start: (isNew: boolean) => string,
  ask: ((card: AskUser) => Promise<Answer>) | null,
  emit: (event: AgentEvent) => void,
): Promise<void> {
  const tally = acpTally(run.program)
  const end = finisher(run, tally, emit)
  let text = ''
  let speaking: unknown
  // What an agent plays back of a session it takes up is not part of this turn.
  let listening = false
  const calls = new Map<string, AcpTool>()
  const own = (call: AcpTool): string | null =>
    run.toolNames?.find((name) => call.kind !== 'execute' && new RegExp(`(^|[^a-z])${name}([^a-z]|$)`).test(call.title ?? '')) ?? null
  const say = (chunk: string): void => {
    text += chunk
    emit({ runId: run.runId, kind: 'delta', text: chunk })
  }
  // Reading and writing in the project, and ForeLens's own tools, need no word from the user; the rest is asked.
  const allowed = async (call: AcpTool, options: { optionId: string; kind: string }[]): Promise<unknown> => {
    const pick = (...kinds: string[]): unknown => {
      const option = kinds.map((k) => options.find((o) => o.kind === k)).find(Boolean)
      return { outcome: option ? { outcome: 'selected', optionId: option.optionId } : { outcome: 'cancelled' } }
    }
    const places = (call.locations ?? []).map((l) => resolve(run.cwd, l.path))
    const inProject = places.length > 0 && places.every((p) => p === run.cwd || p.startsWith(run.cwd + sep))
    if (own(call) || (call.kind !== 'execute' && inProject)) return pick('allow_once', 'allow_always')
    if (!ask) return pick('reject_once', 'reject_always')
    const command = (call.rawInput as { command?: unknown } | undefined)?.command
    const detail = [call.title ?? '', ...places, ...(command ? [Array.isArray(command) ? command.join(' ') : String(command)] : [])].filter(
      (x, i, all) => x && all.indexOf(x) === i,
    )
    const [once, always, never] = ['agent.permission.once', 'agent.permission.always', 'agent.permission.no'].map((k) => run.text(k)) as [
      string,
      string,
      string,
    ]
    const [answer] = await ask({
      questions: [
        {
          header: run.text('agent.permission'),
          question: run.text('agent.permission.ask'),
          detail: `\`\`\`\n${detail.join('\n').slice(0, 11_000)}\n\`\`\``,
          multiSelect: false,
          options: [once, ...(options.some((o) => o.kind === 'allow_always') ? [always] : []), never].map((label) => ({ label })),
        },
      ],
    })
    if (answer?.selected.includes(once)) return pick('allow_once', 'allow_always')
    if (answer?.selected.includes(always)) return pick('allow_always')
    return pick('reject_once', 'reject_always')
  }
  try {
    let stopped = false
    running.set(run.runId, { kill: () => (stopped = true) })
    const agent = await connect(run.program, run.cwd, {
      notification: (method, params) => {
        if (method !== 'session/update' || !listening) return
        const update = params['update'] as AcpTool & { sessionUpdate: string; content?: { type?: string; text?: string }; messageId?: string; status?: string }
        tally.read(params['update'] as Record<string, unknown>)
        const words = update.content?.type === 'text' ? (update.content.text ?? '') : ''
        if (update.sessionUpdate === 'agent_message_chunk' && words) {
          // Each message of a turn is its own paragraph, as is what an agent says after using a tool.
          if (text !== '' && speaking !== (update.messageId ?? 'message') && !text.endsWith('\n\n')) say('\n\n')
          speaking = update.messageId ?? 'message'
          say(words)
        }
        if (update.sessionUpdate === 'agent_thought_chunk' && words) emit({ runId: run.runId, kind: 'thinking', text: words })
        if (update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update') {
          const call = { ...calls.get(update.toolCallId ?? ''), ...update }
          calls.set(update.toolCallId ?? '', call)
          speaking = null
          if (update.status === 'completed' || update.status === 'failed') emit({ runId: run.runId, kind: 'tool', tool: null })
          else if (update.sessionUpdate === 'tool_call') {
            const name = own(call)
            emit({
              runId: run.runId,
              kind: 'tool',
              tool: name ? (CLAUDE_TOOLS[`mcp__forelens__${name}`] ?? name) : (ACP_KINDS[call.kind ?? ''] ?? call.title ?? null),
            })
          }
        }
      },
      request: (method, params) => {
        if (method !== 'session/request_permission') return Promise.reject(new RpcError(`unknown method ${method}`, -32601))
        const call = params['toolCall'] as AcpTool
        return allowed({ ...calls.get(call.toolCallId ?? ''), ...call }, params['options'] as { optionId: string; kind: string }[])
      },
    })
    running.set(run.runId, { kill: agent.stop })
    if (stopped) agent.stop()
    agent.child.on('close', (code) => end({ runId: run.runId, kind: 'error', message: `the agent exited with ${code}` }))
    const can = agent.capabilities.sessionCapabilities ?? {}
    const options = {
      cwd: run.cwd,
      mcpServers: [
        {
          name: 'forelens',
          command: process.execPath,
          args: ['-e', TOOLS_BRIDGE],
          env: [
            { name: 'ELECTRON_RUN_AS_NODE', value: '1' },
            { name: 'FORELENS_TOOLS', value: run.tools! },
          ],
        },
      ],
      ...(can.systemPrompt ? { systemPrompt: { mode: 'append', content: [{ type: 'text', text: run.instructions }] } } : {}),
    }
    const saved = loadSession(run.cwd, run.agentId, run.program)
    const again = can.resume ? 'session/resume' : agent.capabilities.loadSession ? 'session/load' : null
    const taken = saved && again ? await agent.io.request(again, { ...options, sessionId: saved }).catch(() => null) : null
    const session = taken ?? (await agent.io.request('session/new', options))
    const sessionId = taken ? saved! : (session['sessionId'] as string)
    saveSession(run.cwd, run.agentId, run.program, sessionId)
    await opened(run.program, agent.io, sessionId, session)
    listening = true
    // An agent that takes no role instructions gets them with every turn.
    const role = can.systemPrompt ? [] : [{ type: 'text', text: `<instructions>\n${run.instructions}\n</instructions>` }]
    const over = await agent.io.request('session/prompt', { sessionId, prompt: [...role, { type: 'text', text: start(taken === null) }] })
    tally.over(over)
    const reason = String(over['stopReason'])
    end(text.trim() || reason === 'end_turn' ? { runId: run.runId, kind: 'done', text } : { runId: run.runId, kind: 'error', message: reason })
  } catch (error) {
    if (needsSignIn(error)) forgetReady(run.program)
    end({
      runId: run.runId,
      kind: 'error',
      message: needsSignIn(error) ? run.text('agent.signInAgain') : error instanceof Error ? error.message : String(error),
    })
  }
}
