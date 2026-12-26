import { waitingTasks } from './gateway.js'

// Generations on their way to the gateway, which the project's files do not show yet.
const sending = new Map<string, { root: string; title: string }>()
export function whileSending<T>(callId: string, root: string, title: string, send: () => Promise<T>): Promise<T> {
  sending.set(callId, { root, title })
  return send().finally(() => sending.delete(callId))
}

// An agent that hears nothing while its prompt is judged asks for the same thing again, and both would be paid for.
const asked = new Set<string>()
export async function askedOnce<T>(root: string, title: string, ask: () => Promise<T>): Promise<T> {
  const mark = JSON.stringify([root, title])
  if (asked.has(mark) || [...sending.values()].some((s) => s.root === root && s.title === title) || waitingTasks(root).some((w) => !w.got && w.title === title))
    throw new Error(
      `"${title}" is already being judged or made: you asked for it before, and that goes on although it has not answered yet. Its answer comes to you by itself; asking again would pay for it twice. End your reply, or go on with other work. Another try beside it needs a title of its own.`,
    )
  asked.add(mark)
  try {
    return await ask()
  } finally {
    asked.delete(mark)
  }
}
