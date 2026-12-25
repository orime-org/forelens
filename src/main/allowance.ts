import { loadAskEvery, loadAskedAt, saveAskedAt } from './chat-log.js'
import { waitingTasks } from './gateway.js'
import { loadSpending } from './spending.js'

// Agents generate without asking, as long as what a project spends stays within the amount the user set for it. Past
// that they ask once, and a yes is good for as much again.

// Generations on their way to the gateway, which the project's files do not show yet.
const sending = new Map<string, { root: string; title: string; costUsd: number }>()
export function whileSending<T>(callId: string, root: string, title: string, costUsd: number, send: () => Promise<T>): Promise<T> {
  sending.set(callId, { root, title, costUsd })
  return send().finally(() => sending.delete(callId))
}

// An agent that hears nothing while its prompt is judged asks for the same thing again, and both would be paid for.
const asked = new Set<string>()
export async function askedOnce<T>(root: string, title: string, ask: () => Promise<T>): Promise<T> {
  const mark = JSON.stringify([root, title])
  if (asked.has(mark) || [...sending.values()].some((s) => s.root === root && s.title === title) || waitingTasks(root).some((w) => !w.got && w.title === title))
    throw new Error(`"${title}" is already being judged or made: you asked for it before, and that goes on although it has not answered yet. Its answer comes to you by itself; asking again would pay for it twice. End your reply, or go on with other work. Another try beside it needs a title of its own.`)
  asked.add(mark)
  try {
    return await ask()
  } finally {
    asked.delete(mark)
  }
}

// What the project has spent on generations and will have for those still going on, by their estimates.
export function committedUsd(root: string): number {
  const paid = loadSpending(root).filter((s) => s.kind === 'generation')
  const ended = new Set(paid.map((s) => s.id))
  const costs = [...paid.map((s) => s.costUsd ?? 0), ...waitingTasks(root).filter((w) => !ended.has(w.id)).map((w) => w.costUsd ?? 0), ...[...sending.values()].filter((s) => s.root === root).map((s) => s.costUsd)]
  return costs.reduce((sum, cost) => sum + cost, 0)
}

// Whether the user is asked before this one: `costUsd` is null when nobody knows what it costs.
export function hasToAsk(root: string, costUsd: number | null): boolean {
  const every = loadAskEvery(root)
  if (every === null) return false
  return costUsd === null || committedUsd(root) + costUsd > loadAskedAt(root) + every
}

export const saidYesToSpending = (root: string): void => saveAskedAt(root, committedUsd(root))
