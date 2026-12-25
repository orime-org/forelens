import { loadAskEvery, loadAskedAt, saveAskedAt } from './chat-log.js'
import { waitingTasks } from './gateway.js'
import { loadSpending } from './spending.js'

// Agents generate without asking, as long as what a project spends stays within the amount the user set for it. Past
// that they ask once, and a yes is good for as much again.

// Generations on their way to the gateway, which the project's files do not show yet.
const sending = new Map<string, { root: string; costUsd: number }>()
export function whileSending<T>(callId: string, root: string, costUsd: number, send: () => Promise<T>): Promise<T> {
  sending.set(callId, { root, costUsd })
  return send().finally(() => sending.delete(callId))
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
