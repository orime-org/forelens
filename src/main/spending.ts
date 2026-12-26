import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SpendingSchema, type Spending, type Tokens } from '../shared/workspace/records.js'

// What a project used, kept in its folder as one JSONL file: a line per agent call and per generation.
const fileOf = (root: string): string => join(root, '.forelens', 'spending.jsonl')

export function recordSpending(root: string, spending: Spending): void {
  // A run can end after its project's folder is gone.
  if (!existsSync(root)) return
  mkdirSync(join(root, '.forelens'), { recursive: true })
  appendFileSync(fileOf(root), JSON.stringify(spending) + '\n')
}

// Every record once, newest first: a generation read again after ForeLens was closed is written again.
export function loadSpending(root: string): Spending[] {
  if (!existsSync(fileOf(root))) return []
  const byId = new Map<string, Spending>()
  for (const line of readFileSync(fileOf(root), 'utf8').split('\n')) {
    try {
      const s = SpendingSchema.parse(JSON.parse(line))
      byId.set(s.id, s)
    } catch {
      // The empty last line, or one cut off while it was written.
    }
  }
  return [...byId.values()].sort((a, b) => b.at.localeCompare(a.at))
}

// Counts the tokens of one agent call from what its program reports. `input` is all input, `cached` the part of it
// read from the cache.
export interface Tally {
  tokens(): Tokens | null
  model: string | undefined
}
const count = (x: unknown): number => (typeof x === 'number' && x > 0 ? x : 0)
const sum = (all: Iterable<Tokens>): Tokens | null =>
  [...all].reduce<Tokens | null>(
    (a, b) => ({ input: (a?.input ?? 0) + b.input, cached: (a?.cached ?? 0) + b.cached, output: (a?.output ?? 0) + b.output }),
    null,
  )

// Claude Code reports each model call as it starts and ends, and a subagent's in its messages. The totals in its result
// go on from the calls before when a session is resumed, so they are not this call's.
export function claudeTally(): Tally & { read(event: Record<string, unknown>): void } {
  const calls = new Map<string, Tokens>()
  const open = new Map<unknown, string>()
  const start = (message: { id?: string; model?: string; usage?: Record<string, unknown> } | undefined): string | null => {
    if (!message?.id || !message.usage) return null
    const u = message.usage
    const cached = count(u['cache_read_input_tokens'])
    if (!calls.has(message.id))
      calls.set(message.id, { input: count(u['input_tokens']) + cached + count(u['cache_creation_input_tokens']), cached, output: count(u['output_tokens']) })
    return message.id
  }
  const tally = {
    model: undefined as string | undefined,
    tokens: () => sum(calls.values()),
    read: (event: Record<string, unknown>): void => {
      const parent = event['parent_tool_use_id'] ?? null
      if (event['type'] === 'assistant') start(event['message'] as Parameters<typeof start>[0])
      if (event['type'] !== 'stream_event') return
      const inner = event['event'] as { type?: string; message?: Parameters<typeof start>[0]; usage?: Record<string, unknown> }
      if (inner.type === 'message_start') {
        const id = start(inner.message)
        if (id) open.set(parent, id)
        if (parent === null) tally.model = inner.message?.model ?? tally.model
      }
      const call = calls.get(open.get(parent) ?? '')
      if (inner.type === 'message_delta' && call && inner.usage) call.output = count(inner.usage['output_tokens'])
    },
  }
  return tally
}

// Codex reports a thread's running total after each model call, with that call's own; on a resumed thread it says the
// last turn's again first. A turn's own is the total since before its first call.
export function codexTally(): Tally & { read(params: Record<string, unknown>): void; turn(id: string): void } {
  type Counts = Record<'inputTokens' | 'cachedInputTokens' | 'outputTokens', unknown>
  const turns = new Map<string, { first: Tokens; own: Tokens; total: Tokens }>()
  let current = ''
  const read = (c: Counts): Tokens => ({ input: count(c.inputTokens), cached: count(c.cachedInputTokens), output: count(c.outputTokens) })
  return {
    model: undefined,
    turn: (id) => void (current = id),
    read: (params) => {
      const usage = params['tokenUsage'] as { total: Counts; last: Counts } | undefined
      if (!usage) return
      const id = String(params['turnId'])
      const total = read(usage.total)
      const seen = turns.get(id)
      if (seen) seen.total = total
      else turns.set(id, { first: total, own: read(usage.last), total })
    },
    tokens: () => {
      const t = turns.get(current)
      if (!t) return null
      const since = (k: keyof Tokens): number => Math.max(0, t.total[k] - t.first[k]) + t.own[k]
      return { input: since('input'), cached: since('cached'), output: since('output') }
    },
  }
}

// An agent of the registry reports each model call in a `token_usage` update. Many still send `usage` when a turn ends,
// which can be the turn's, the session's or the last call's: it is counted for the agents whose code fills it with the
// turn's.
const TURN_USAGE = new Set(['gemini', 'opencode', 'opencode-v2', 'mistral-vibe'])
export function acpTally(program: string): Tally & { read(update: Record<string, unknown>): void; over(result: Record<string, unknown>): void } {
  const calls: Tokens[] = []
  const tally = {
    model: undefined as string | undefined,
    tokens: () => sum(calls),
    over: (result: Record<string, unknown>): void => {
      const usage = result['usage'] as Record<string, unknown> | undefined
      if (!usage || calls.length > 0 || !TURN_USAGE.has(program)) return
      const [input, output, cached] = [count(usage['inputTokens']), count(usage['outputTokens']), count(usage['cachedReadTokens'])]
      const beside = cached + count(usage['cachedWriteTokens'])
      // Some count the cached input in the input, others beside it; the total tells which.
      calls.push({ input: count(usage['totalTokens']) >= input + output + beside ? input + beside : input, cached, output })
    },
    read: (update: Record<string, unknown>): void => {
      const usage = update['usage'] as Record<string, unknown> | undefined
      if (update['sessionUpdate'] !== 'token_usage' || !usage) return
      const output = count(usage['outputTokens'])
      calls.push({ input: count(usage['inputTokens']) || Math.max(0, count(usage['totalTokens']) - output), cached: count(usage['cachedReadTokens']), output })
      if (typeof update['model'] === 'string') tally.model = update['model']
    },
  }
  return tally
}
