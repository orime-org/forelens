import { appendFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { acpTally, claudeTally, codexTally, loadSpending, recordSpending } from '../spending.js'

describe('the tokens of one agent call', () => {
  it('adds up Claude Code calls, with all input and the part read from the cache, once each', () => {
    const t = claudeTally()
    const start = (id: string, parent: string | null, usage: object): void =>
      t.read({ type: 'stream_event', parent_tool_use_id: parent, event: { type: 'message_start', message: { id, model: parent ? 'small' : 'large', usage } } })
    start('a', null, { input_tokens: 2, cache_creation_input_tokens: 100, cache_read_input_tokens: 1000, output_tokens: 1 })
    t.read({ type: 'assistant', parent_tool_use_id: null, message: { id: 'a', usage: { input_tokens: 2, cache_read_input_tokens: 1000, output_tokens: 1 } } })
    t.read({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_delta', usage: { output_tokens: 40 } } })
    // A subagent's call is only in its message.
    t.read({ type: 'assistant', parent_tool_use_id: 'x', message: { id: 'b', usage: { input_tokens: 10, output_tokens: 5 } } })
    // The result's totals go on from earlier calls of the session.
    t.read({ type: 'result', modelUsage: { large: { inputTokens: 999_999 } } })
    expect(t.tokens()).toEqual({ input: 1112, cached: 1000, output: 45 })
    expect(t.model).toBe('large')
  })

  it("counts a resumed Codex thread's new turn alone", () => {
    const t = codexTally()
    const say = (turnId: string, total: number[], last: number[]): void => {
      const c = ([inputTokens, cachedInputTokens, outputTokens]: number[]): object => ({ inputTokens, cachedInputTokens, outputTokens })
      t.read({ turnId, tokenUsage: { total: c(total), last: c(last) } })
    }
    say('old', [29067, 0, 5], [29067, 0, 5])
    say('new', [70236, 27625, 10], [41169, 27625, 5])
    say('new', [111_236, 67_625, 30], [41_000, 40_000, 20])
    t.turn('new')
    expect(t.tokens()).toEqual({ input: 82_169, cached: 67_625, output: 25 })
  })

  it('adds up the calls a registry agent reports, and says nothing for one that reports none', () => {
    const t = acpTally('stand-in')
    expect(t.tokens()).toBeNull()
    t.read({ sessionUpdate: 'usage_update', used: 5, size: 10 })
    expect(t.tokens()).toBeNull()
    t.read({ sessionUpdate: 'token_usage', model: 'm', usage: { totalTokens: 21_000, inputTokens: 18_000, outputTokens: 3000, cachedReadTokens: 12_000 } })
    t.read({ sessionUpdate: 'token_usage', usage: { totalTokens: 100, outputTokens: 10 } })
    expect(t.tokens()).toEqual({ input: 18_090, cached: 12_000, output: 3010 })
  })

  it("takes a turn's own usage only from the agents known to send it, with the cached input counted once", () => {
    const over = (program: string, usage: object): unknown => {
      const t = acpTally(program)
      t.over({ stopReason: 'end_turn', usage })
      return t.tokens()
    }
    expect(over('gemini', { inputTokens: 100, outputTokens: 10, cachedReadTokens: 80, totalTokens: 110 })).toEqual({ input: 100, cached: 80, output: 10 })
    expect(over('opencode', { inputTokens: 20, outputTokens: 10, cachedReadTokens: 80, cachedWriteTokens: 5, totalTokens: 115 })).toEqual({
      input: 105,
      cached: 80,
      output: 10,
    })
    expect(over('kilo', { inputTokens: 20, outputTokens: 10, totalTokens: 30 })).toBeNull()
  })
})

describe("a project's spending", () => {
  const root = mkdtempSync(join(tmpdir(), 'fl-spending-'))
  afterAll(() => rmSync(root, { recursive: true }))
  it('is kept in its folder, newest first and each once, past a broken line', () => {
    expect(loadSpending(root)).toEqual([])
    const call = {
      kind: 'agent' as const,
      id: 'r1',
      at: '2026-12-23T01:00:00.000Z',
      agentId: 'director',
      program: 'claude',
      tokens: { input: 5, cached: 4, output: 1 },
    }
    const clip = {
      kind: 'generation' as const,
      id: 't1',
      at: '2026-12-23T02:00:00.000Z',
      agentId: 'filming',
      title: 'Rain',
      model: 'seedance-2.5',
      costUsd: 0.4,
      failed: false,
    }
    recordSpending(root, call)
    recordSpending(root, clip)
    appendFileSync(join(root, '.forelens', 'spending.jsonl'), '{"kind":"agent","id"\n')
    recordSpending(root, clip)
    expect(loadSpending(root)).toEqual([clip, call])
  })
})
