import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { TOOLS_BRIDGE, type Answer, type AskUser } from './agent-tools.js'
import { connect, forgetReady, needsSignIn, opened } from './acp-agents.js'
import { claudeLimits, codexLimits } from './agent-limits.js'
import type { WindowsSandbox } from './codex-sandbox.js'
import { env, GROUP, lines, rpc, RpcError, starting, stopper } from './agent-process.js'
import { acpTally, claudeTally, codexTally } from './spending.js'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { type AgentTool, type AgentRun, type AgentEvent, loadSession, saveSession, toldAnew, wasTold } from './agent-run.js'
import { running, finisher, heard } from './agent-work.js'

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
  mcp__forelens__answer_review: 'review',
  mcp__forelens__accept_result: 'library',
  mcp__forelens__record_video: 'record',
  mcp__forelens__photograph_set: 'shoot',
  mcp__forelens__photograph_shot: 'shoot',
  mcp__forelens__take_frame: 'shoot',
  mcp__forelens__take_clip: 'shoot',
  mcp__forelens__render_shot: 'render',
  mcp__forelens__paint_target: 'generate',
  mcp__forelens__generate: 'generate',
  mcp__forelens__library: 'library',
  mcp__forelens__take_from_library: 'library',
  mcp__forelens__add_to_library: 'library',
  mcp__forelens__place_real_video: 'place',
  mcp__forelens__take_sound: 'sound',
  mcp__forelens__listen: 'check',
  mcp__forelens__take_apart: 'apart',
  mcp__forelens__subtitles: 'subtitles',
  mcp__forelens__list_models: 'guide',
  mcp__forelens__scene_format: 'guide',
  mcp__forelens__outside_tools: 'outside',
  mcp__forelens__use_outside_tool: 'outside',
  mcp__forelens__computer: 'computer',
  mcp__forelens__use_computer: 'computer',
  mcp__forelens__take_outside_files: 'files',
  mcp__forelens__put_outside_files: 'files',
}
const CODEX_ITEMS: Record<string, AgentTool> = { commandExecution: 'command', fileChange: 'writeFile', webSearch: 'web', plan: 'plan' }

// `fresh`: this Claude Code can be told to read its instructions anew at every start (--system-prompt-snapshot).
export function runClaude(run: AgentRun, fresh: boolean, emit: (event: AgentEvent) => void): void {
  const session = loadSession(run.cwd, run.agentId, 'claude')
  const folder = mkdtempSync(join(tmpdir(), 'forelens-told-'))
  const told = join(folder, 'instructions.md')
  writeFileSync(told, run.instructions, { mode: 0o600 })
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
    // In a file: Windows allows a command line of 32,767 characters, and the instructions grow with the film.
    '--append-system-prompt-file',
    told,
    ...(fresh ? ['--system-prompt-snapshot', 'off'] : []),
    '--settings',
    claudeLimits(),
    ...(session ? ['--resume', session] : []),
  ]
  // An answer can take as long as the user needs.
  const child = spawn(...starting('claude', args), {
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
    // A try turned down is not that yet: the next one may come with a sign-in renewed by itself.
    if (event['error'] === 'authentication_failed') end({ runId: run.runId, kind: 'error', message: 'authentication_failed', signIn: true })
    else if (event['subtype'] === 'api_retry') emit({ runId: run.runId, kind: 'tool', tool: 'reconnect' })
    if (event['type'] === 'user' && event['isReplay'] === true && unread.includes(event['uuid'] as string)) {
      unread.splice(unread.indexOf(event['uuid'] as string), 1)
      if (event['uuid'] !== first) heard(run.runId, emit)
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
  for (const over of ['error', 'close']) child.on(over, () => rmSync(folder, { recursive: true, force: true }))
  child.on('error', (error) => end({ runId: run.runId, kind: 'error', message: error.message }))
  child.on('close', (code) =>
    end(code === 0 ? { runId: run.runId, kind: 'done', text } : { runId: run.runId, kind: 'error', message: stderr.trim() || `exited with ${code}` }),
  )
}

// Codex tries a request that was turned down for want of a sign-in ten times over, for half a minute and more.
const isSignedOut = (error: unknown): boolean => {
  const info = (error as { codexErrorInfo?: unknown } | null | undefined)?.codexErrorInfo
  return info === 'unauthorized' || Object.values(Object(info)).some((v) => (v as { httpStatusCode?: unknown } | null)?.httpStatusCode === 401)
}

// Codex streams through its app server (JSON-RPC over stdio): start or resume the agent's thread, start a turn, read
// the agent message deltas until the turn completes.
export function runCodex(run: AgentRun, sandbox: WindowsSandbox | null, emit: (event: AgentEvent) => void): void {
  const child = spawn(
    ...starting('codex', [
      'app-server',
      '-c',
      `mcp_servers.forelens.url="${run.tools}"`,
      '-c',
      'mcp_servers.forelens.tool_timeout_sec=86400',
      '-c',
      'mcp_servers.forelens.default_tools_approval_mode="approve"',
      // Left alone, Codex sends one call at a time, and those still waiting behind a slow one are lost when the turn ends.
      '-c',
      'mcp_servers.forelens.supports_parallel_tool_calls=true',
      ...codexLimits(run.cwd, sandbox),
    ]),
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
  let lost = false
  const io = rpc(child, {
    notification: (method, params) => {
      if (lost && method.startsWith('item/')) {
        lost = false
        emit({ runId: run.runId, kind: 'tool', tool: null })
      }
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
      if (method === 'item/started' && item?.type === 'userMessage' && read++ > 0) heard(run.runId, emit)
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
      if (method === 'error') {
        const message = (params['error'] as { message?: string } | undefined)?.message ?? JSON.stringify(params)
        if (isSignedOut(params['error'])) end({ runId: run.runId, kind: 'error', message, signIn: true })
        else if (params['willRetry'] !== true) end({ runId: run.runId, kind: 'error', message })
        else {
          // An error Codex goes on to try again is not the end of the turn.
          lost = true
          emit({ runId: run.runId, kind: 'tool', tool: 'reconnect' })
        }
      }
      if (method === 'turn/completed') {
        const turn = params['turn'] as { status?: string; error?: { message?: string } | null } | undefined
        end(
          turn?.status === 'failed'
            ? { runId: run.runId, kind: 'error', message: turn.error?.message ?? 'the turn failed', ...(isSignedOut(turn.error) ? { signIn: true } : {}) }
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
    const taken = saved ? await io.request('thread/resume', { threadId: saved, ...options }).catch(() => null) : null
    const opened = taken ?? (await io.request('thread/start', options))
    threadId = (opened['thread'] as { id: string }).id
    if (typeof opened['model'] === 'string') tally.model = opened['model']
    saveSession(run.cwd, run.agentId, run.program, threadId)
    // A thread taken up again keeps the instructions it began with, so changed ones are put into it.
    let message = run.message
    if (taken && !wasTold(run)) {
      const anew = toldAnew(run.instructions)
      const items = [{ type: 'message', role: 'developer', content: [{ type: 'input_text', text: anew }] }]
      // An older Codex cannot have anything put into a thread; there they come with the turn.
      await io.request('thread/inject_items', { threadId, items }).catch(() => (message = `${anew}\n\n${message}`))
    }
    await io.request('turn/start', { threadId, input: [{ type: 'text', text: message, text_elements: [] }] })
    saveSession(run.cwd, run.agentId, run.program, threadId, run.instructions)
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
export async function runAcp(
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
    // An agent that takes no role instructions gets them with every turn; one that does may go on with those its session
    // began with, so it gets changed ones with the turn.
    const role = !can.systemPrompt ? `<instructions>\n${run.instructions}\n</instructions>` : taken && !wasTold(run) ? toldAnew(run.instructions) : null
    const prompt = [...(role ? [role] : []), start(taken === null)].map((text) => ({ type: 'text', text }))
    const over = await agent.io.request('session/prompt', { sessionId, prompt })
    saveSession(run.cwd, run.agentId, run.program, sessionId, run.instructions)
    tally.over(over)
    const reason = String(over['stopReason'])
    end(text.trim() || reason === 'end_turn' ? { runId: run.runId, kind: 'done', text } : { runId: run.runId, kind: 'error', message: reason })
  } catch (error) {
    if (needsSignIn(error)) forgetReady(run.program)
    end({
      runId: run.runId,
      kind: 'error',
      message: error instanceof Error ? error.message : String(error),
      ...(needsSignIn(error) ? { signIn: true } : {}),
    })
  }
}
