import { z } from 'zod'

// Who does a project's work, as settings and projects keep it: `claude` and `chatgpt` (Claude Code and Codex, which
// ForeLens speaks to directly), or the id of an agent in the Agent Client Protocol registry.
const AgentId = z.string().regex(/^[a-z0-9][a-z0-9._-]*$/)
export const WorkerSchema = AgentId.refine((id) => id !== 'apiKey')
export type Program = 'claude' | 'codex' | (string & {})
// What the two that ForeLens speaks to directly are signed in to.
export const ACCOUNTS: Record<string, string> = { claude: 'Claude', codex: 'ChatGPT' }
export const programOf = (worker: string): Program => (worker === 'chatgpt' ? 'codex' : worker)

const Binary = z.object({
  archive: z.url({ protocol: /^https$/ }),
  sha256: z.string().optional(),
  cmd: z.string().min(1),
  args: z.array(z.string()).default([]),
  env: z.record(z.string(), z.string()).default({}),
})
const Package = z.object({
  package: z.string().regex(/^[@\w][\w@./=-]*$/),
  args: z.array(z.string()).default([]),
  env: z.record(z.string(), z.string()).default({}),
})
export const RegistryAgentSchema = z.object({
  id: AgentId,
  name: z.string().min(1),
  version: z.string().regex(/^[\w.+-]+$/),
  description: z.string().default(''),
  license: z.string().default(''),
  distribution: z.object({ binary: z.record(z.string(), Binary).optional(), npx: Package.optional(), uvx: Package.optional() }),
})
export type RegistryAgent = z.infer<typeof RegistryAgentSchema>

// Claude Code and Codex are reached directly; the other two are old names of OpenCode and Kimi Code.
const SKIPPED = new Set(['claude-acp', 'codex-acp', 'opencode-v2', 'kimi'])
// The setting of a session the agent marks as its model; its choices may come in groups.
const Choice = z.object({ value: z.string(), name: z.string() })
export function modelOf(opened: Record<string, unknown>): AgentModel | null {
  const options = z.array(z.unknown()).catch([]).parse(opened['configOptions'])
  for (const raw of options) {
    const o = z
      .object({
        id: z.string(),
        category: z.literal('model'),
        currentValue: z.string(),
        options: z.array(z.union([Choice, z.object({ options: z.array(Choice) })])),
      })
      .safeParse(raw).data
    if (o)
      return { option: o.id, current: o.currentValue, choices: o.options.flatMap((c) => ('options' in c ? c.options : [{ value: c.value, name: c.name }])) }
  }
  return null
}

// The agents a scene was made with in ForeLens; they are offered first.
export const TRIED = new Set(['opencode'])

// The agents of a registry file that can run on this computer. An entry ForeLens cannot read is left out, so that one
// new kind of entry does not take the whole list away.
export function readRegistry(raw: unknown, platform: string): RegistryAgent[] {
  return z
    .object({ agents: z.array(z.unknown()) })
    .parse(raw)
    .agents.flatMap((a) => RegistryAgentSchema.safeParse(a).data ?? [])
    .filter((a) => !SKIPPED.has(a.id) && (a.distribution.binary?.[platform] || a.distribution.npx || a.distribution.uvx))
}

// How the command of an npm package is picked, as npx does: its only one, or the one named after the package.
export function binOf(name: string, bin: string | Record<string, string>): string | undefined {
  if (typeof bin === 'string') return bin
  return bin[name.replace(/^@[^/]+\//, '')] ?? Object.values(bin)[0]
}

// What an agent in the list shows; `found` when it can be started without installing it.
export interface ListedAgent {
  id: string
  name: string
  description: string
  license: string
  tried: boolean
  found: boolean
}
// The models an agent offers, on the account or key the user gave it, and the one it works with.
export const AgentModelSchema = z.object({ option: z.string(), current: z.string(), choices: z.array(z.object({ value: z.string(), name: z.string() })) })
export type AgentModel = z.infer<typeof AgentModelSchema>
export interface AgentStatus {
  installed: boolean
  // Signed in, or set up with a key of the user's own.
  loggedIn: boolean
  // What ForeLens is doing for this agent now, after the user asked for it, and how much of a download is there.
  busy: 'install' | 'login' | null
  percent: number | null
  // The ways the agent offers to sign in; empty when there is just the one.
  methods: { id: string; name: string }[]
  // Why an installed agent does not start.
  problem: string | null
  // The version ForeLens installed is older than the published one.
  outdated: boolean
  // The agent has a screen of its own in a terminal, where its account, key and model are set.
  terminal: boolean
  model: AgentModel | null
}
