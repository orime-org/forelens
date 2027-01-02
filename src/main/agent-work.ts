import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { forgetRun, type Tool } from './agent-tools.js'
import type { Studio } from './studio.js'
import { keepJob, keptJobs, type KeptJob } from './kept-jobs.js'
import type { Stage } from '../shared/review.js'
import { waitingTasks } from './gateway.js'
import type { Task } from '../shared/workspace/records.js'
import { recordSpending, type Tally } from './spending.js'
import type { AgentRun, AgentEvent, JobFor, Project } from './agent-run.js'
import { preparing } from './agent-programs.js'

// `say` gives the agent a message in the middle of its turn, which it reads at its next step (`heard`); resolves to
// whether it was taken.
export const running = new Map<string, { kill(): void; say?(text: string): Promise<boolean> }>()

// Work that goes on after the run that started it: its report goes back to the agent as a message. `keep`: what the
// project keeps of it until it is over, for work that nothing else takes up again.
const going = new Set<string>()
const stoppedJobs = new Set<string>()
let quitting = false
export function inBackground(
  parent: Pick<AgentRun, 'projectId' | 'agentId'>,
  title: string,
  work: (jobId: string) => Promise<string>,
  emit: (event: AgentEvent) => void,
  {
    jobId = randomUUID(),
    reportTo,
    made,
    keep,
    said,
    forAgent,
  }: {
    jobId?: string
    reportTo?: Task['reportTo'] | null | undefined
    made?: JobFor | undefined
    keep?: { cwd: string; asked?: string | undefined; reportTo: Task['reportTo'] }
    // Its report is what the agent has to say, and is not given back to it.
    said?: true
    // Written to the agent and not to the user.
    forAgent?: true | undefined
  },
): void {
  // What a job starts belongs to the agent whose job it is.
  const agentId = parent.agentId.replace(/\.job-.*$/, '')
  const job: KeptJob = { id: jobId, agentId, title, ...(keep?.asked ? { asked: keep.asked } : {}), ...(keep?.reportTo ? { reportTo: keep.reportTo } : {}) }
  const report = (state: 'started' | 'done' | 'failed' | 'stopped' | 'said', text: string): void => {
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
      ...(forAgent ? { forAgent } : {}),
    })
  }
  report('started', '')
  work(jobId).then(
    (text) => report(said ? 'said' : 'done', text),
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
export const madeFor = ({ scene, scenes }: { scene?: string | undefined; scenes?: string[] | undefined }): JobFor => ({
  ...(scene ? { scene } : {}),
  scenes: [...new Set([...(scene ? [scene] : []), ...(scenes ?? [])])],
})

// Submits a generation, whether or not the agent that asked for it is still at work. `reportTo`: who handed out the work
// it belongs to. `inTurn`: the agent asked for it just now, so the window counts it to the turn that is going on.
export const askedIn = (input: unknown): string | undefined => z.object({ prompt: z.string() }).safeParse(input).data?.prompt

// The background jobs going on, by id.
export const jobs = new Map<string, { projectId: string; agentId: string; title: string }>()

// Somebody judges in these, which takes minutes, and an agent can end its turn while they work: Codex lets go of a call
// that is slow and does not wait for it. What was asked for then goes on as a background job, and what the agent would
// have been answered comes to it as that job's report. Only the user, or an agent on their word, stops it.
const OUTLASTING: Record<string, Stage> = {
  generate: 'words',
  review_scene: 'white',
  review_film: 'film',
  answer_review: 'sample',
  write_plan: 'script',
  add_to_library: 'cast',
  task_table: 'work',
}
interface Call {
  stop: AbortController
  carryOn(): void
}
export const calls = new Map<string, Set<Call>>()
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
            // What became of a generation is told in the user's language.
            forAgent: tool.name === 'generate' ? undefined : true,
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

export function stopAgent(runId: string): void {
  if (going.has(runId)) stoppedJobs.add(runId)
  for (const { stop } of calls.get(runId) ?? []) stop.abort()
  running.get(runId)?.kill()
}

// How many of the messages said to each agent in its turn it has not read yet.
const waiting = new Map<string, number>()
export const unheard = (runId: string): boolean => (waiting.get(runId) ?? 0) > 0
export const heard = (runId: string, emit: (event: AgentEvent) => void): void => {
  waiting.set(runId, (waiting.get(runId) ?? 1) - 1)
  emit({ runId, kind: 'heard' })
}
export async function sayToAgent(runId: string, text: string): Promise<boolean> {
  const say = running.get(runId)?.say
  if (!say) return false
  waiting.set(runId, (waiting.get(runId) ?? 0) + 1)
  const taken = await say(text)
  if (!taken) waiting.set(runId, (waiting.get(runId) ?? 1) - 1)
  return taken
}

// The agents' programs are processes of their own and go on by themselves once the app is gone.
export function stopAgents(): void {
  quitting = true
  for (const { stop } of [...calls.values()].flatMap((c) => [...c])) stop.abort()
  for (const child of running.values()) child.kill()
  for (const { stop } of preparing.values()) stop.abort()
}

// Calls `done` once, whichever way the run ends, and keeps what the run used in the project.
export function finisher(run: AgentRun, tally: Tally, emit: (event: AgentEvent) => void): (event: AgentEvent) => void {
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
    waiting.delete(runId)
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
