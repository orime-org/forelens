import type { AskUser, Tool } from './agent-tools.js'
import type { Program } from '../shared/agents.js'
import { SKILLS_MARK } from './project-rules.js'
import type { Studio } from './studio.js'
import type { Breakdown } from '../shared/workspace/breakdown.js'
import type { CrewMember, Step, Task } from '../shared/workspace/records.js'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// The scenes a generation is for, so that the window shows it there while it runs; `scene`: whose finished version it is.
export type JobFor = { scene?: string; scenes: string[] }
// What a run reports: reply text as it streams, then the whole reply, or why it failed.
export type AgentEvent =
  | { runId: string; kind: 'delta'; text: string }
  | { runId: string; kind: 'done'; text: string }
  // `signIn`: the service did not take the agent for one that is signed in.
  | { runId: string; kind: 'error'; message: string; signIn?: true }
  | { runId: string; kind: 'ask'; projectId: string; agentId: string; callId: string; card: AskUser }
  | { runId: string; kind: 'thinking'; text: string }
  | { runId: string; kind: 'tool'; tool: AgentTool | null }
  // The agent has read the first of the messages said to it in the middle of its turn that it had not read yet.
  | { runId: string; kind: 'heard' }
  // The director handed work to an agent of the crew.
  | { runId: string; kind: 'assign'; agent: string; title: string; task: string }
  // The project's director took agents into the crew, or let some go, by id.
  | { runId: string; kind: 'crew'; add: CrewMember[]; remove: string[] }
  // An agent, by its name, stopped work, by task id, and why.
  | { runId: string; kind: 'stopWork'; taskIds: string[]; by: string; why: string }
  // The director wrote the film's task table.
  | { runId: string; kind: 'steps'; steps: Step[] }
  // Somebody who did not make it has looked whether a row of it is done.
  | { runId: string; kind: 'checked'; projectId: string; title: string; holds: boolean }
  // The director wrote the film's plan, script and shots.
  | { runId: string; kind: 'plan'; projectId: string; plan: Breakdown }
  // A job an agent started in the background, as it starts and ends; the run that started it may be over by then.
  // `reportTo`: for a generation, who handed out the work it belongs to, or null. `cut`: ForeLens was closed before it was
  // over. `said`: over, and its report is the agent's own word in its chat, which nothing follows on. `forAgent`: its report is
  // what a tool answers the agent, who tells the user what it comes to; the chat only says that it ended.
  | {
      runId: string
      kind: 'background'
      projectId: string
      agentId: string
      title: string
      state: 'started' | 'done' | 'failed' | 'stopped' | 'cut' | 'said'
      report: string
      reportTo?: Task['reportTo'] | null
      for?: JobFor
      forAgent?: true
    }
  // What a background job is doing now: the last thing its worker said, and the tool it is using.
  | { runId: string; kind: 'backgroundProgress'; projectId: string; said: string; tool: AgentTool | null }

// Each agent of a project keeps one session of its program, resumed on every message, so it remembers the
// conversation itself. The session id is kept in the agent's working folder, with a mark of the instructions the session
// was last given: a program goes on with the ones a session began with, whatever it is started with later.
// `skills`: the mark of the skills that were in the project then; an agent does not read one again by itself.
type Session = { program?: string; sessionId?: string; told?: string; skills?: string }
const sessionFile = (cwd: string, agentId: string): string => join(cwd, '.forelens', 'agents', `${agentId}.json`)
const session = (cwd: string, agentId: string, program: Program): Session | null => {
  try {
    const saved = JSON.parse(readFileSync(sessionFile(cwd, agentId), 'utf8')) as Session
    return saved.program === program && typeof saved.sessionId === 'string' ? saved : null
  } catch {
    return null
  }
}
const markOf = (instructions: string): string => createHash('sha256').update(instructions).digest('hex')
export const loadSession = (cwd: string, agentId: string, program: Program): string | null => session(cwd, agentId, program)?.sessionId ?? null
// Whether the session it goes on with has been given these instructions.
export const wasTold = (run: Pick<AgentRun, 'cwd' | 'agentId' | 'program' | 'instructions'>): boolean =>
  session(run.cwd, run.agentId, run.program)?.told === markOf(run.instructions)
// What an agent that goes on with a session is told when the skills are no longer those it may have read in it.
export const skillsAnew = (run: Pick<AgentRun, 'cwd' | 'agentId' | 'program'>): string =>
  session(run.cwd, run.agentId, run.program)?.skills === SKILLS_MARK
    ? ''
    : 'The skills ForeLens keeps in this project have changed since you last worked here. One you read earlier in this conversation may be out of date: open its file again before you go by it.\n\n'
// `told`: the instructions the session has now been given; left out, what was known of that stays.
export function saveSession(cwd: string, agentId: string, program: Program, sessionId: string, told?: string): void {
  mkdirSync(join(cwd, '.forelens', 'agents'), { recursive: true })
  const before = session(cwd, agentId, program)
  const mark = told === undefined ? (before?.sessionId === sessionId ? before.told : undefined) : markOf(told)
  writeFileSync(sessionFile(cwd, agentId), JSON.stringify({ program, sessionId, skills: SKILLS_MARK, ...(mark ? { told: mark } : {}) }))
}
// What a session is told when its instructions have changed since it was last given them.
export const toldAnew = (instructions: string): string =>
  `<instructions>\nYour instructions have changed. These replace all of the ones you were given before; where something said or done earlier in this conversation goes by the old ones, go by these from now on.\n\n${instructions}\n</instructions>`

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

export type Project = Pick<AgentRun, 'cwd' | 'projectId'>

// What the agent's program is using now, in the kinds the chat names; any other tool goes by its own name.
export type AgentTool = 'command' | 'writeFile' | 'readFile' | 'web' | 'ask' | 'plan' | 'assign' | 'passOn' | 'crew' | 'background' | 'reconnect' | string
