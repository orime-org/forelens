import { z } from 'zod'

// Programs and services of others that the user lets the crew work with, such as Blender or a stock library: servers of
// the Model Context Protocol, reached by a command on this computer or an address.
export const ServerSchema = z.union([
  z.object({ command: z.string().min(1), args: z.array(z.string()).default([]), env: z.record(z.string(), z.string()).default({}) }),
  z.object({ url: z.url({ protocol: /^https?$/ }), headers: z.record(z.string(), z.string()).default({}) }),
])
export type Server = z.infer<typeof ServerSchema>
export interface NamedServer {
  name: string
  server: Server
}

// What the settings show of one. `where`: how it is reached, without the secrets in it.
export interface OutsideTool {
  id: string
  name: string
  where: string
  // The user no longer wants to be asked before it is used.
  always: boolean
}
// Whether it answers now: what it can do, or why not.
export type OutsideState = { tools: string[] } | { problem: string; signIn?: true }

// Where in the project folder the files are that they answer with.
export const OUTSIDE_DIR = 'outside'

const NAME_MAX = 30
const named = (name: string): string => name.trim().slice(0, NAME_MAX) || 'tool'

// The words of a command line, as a shell takes them apart.
const wordsOf = (line: string): string[] =>
  [...line.matchAll(/(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|(\\.|[^\s"'\\])+)+/g)].map(([word]) =>
    word.replace(/"((?:[^"\\]|\\.)*)"|'([^']*)'|\\(.)/g, (_all, double?: string, single?: string, escaped?: string) =>
      double !== undefined ? double.replace(/\\(["\\])/g, '$1') : (single ?? escaped ?? ''),
    ),
  )
// Programs that only start another one.
const STARTERS = /^(npx|pnpx|bunx|uvx|pipx|npm|pnpm|yarn|bun|uv|node|deno|python[\d.]*|py|docker|podman|cmd|sh|bash|zsh)(\.exe|\.cmd)?$/i
// What a command starts: the program, or the package or script a starter names, without a version, a scope or what every
// such name has. A word that may hold a secret, such as an option's value, never becomes the name shown.
function nameOf(words: string[]): string {
  const named = STARTERS.test(words[0]!.split(/[\\/]/).at(-1)!) ? words.slice(1).find((w) => !/^-|=|^(exec|dlx|run|x)$|^\/c$/.test(w)) : undefined
  const said = named ?? words[0]!
  const last = said
    .replace(/(?<=.)@[^/@]*$/, '')
    .split(/[\\/]/)
    .at(-1)!
  return last.replace(/\.\w+$/, '').replace(/^(mcp-server-|server-|mcp-)|(-mcp-server|-server|-mcp)$/g, '') || last
}

// What the user pasted: the settings a tool's own page gives (JSON, as Claude, Cursor or VS Code take them), a command, or
// an address. Null when it is none of these.
export function readServers(pasted: string): NamedServer[] | null {
  const text = pasted.trim()
  if (text === '') return null
  if (/^https?:\/\/\S+$/i.test(text)) {
    const server = ServerSchema.safeParse({ url: text })
    return server.success ? [{ name: named(new URL(text).hostname.replace(/^(www|mcp|api)\./, '').split('.')[0]!), server: server.data }] : null
  }
  if (/^["{]/.test(text)) {
    const read = [text, `{${text.replace(/,\s*$/, '')}}`].map(parsed).find((v) => v !== undefined)
    if (read === undefined) return text.startsWith('{') ? null : [ofCommand(text)]
    return serversIn(read)
  }
  if (text.includes('\n')) return null
  return [ofCommand(text)]
}
const ofCommand = (line: string): NamedServer => {
  const [command, ...args] = wordsOf(line) as [string, ...string[]]
  return { name: named(nameOf([command, ...args])), server: { command, args, env: {} } }
}
const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

// The servers in such settings, whatever stands around them; null when there is none or one cannot be read.
export function serversIn(settings: unknown): NamedServer[] | null {
  const one = ServerSchema.safeParse(settings)
  if (one.success)
    return [{ name: named('command' in one.data ? nameOf([one.data.command, ...one.data.args]) : new URL(one.data.url).hostname), server: one.data }]
  const all = z.record(z.string(), z.unknown()).safeParse(settings)
  if (!all.success) return null
  const inside = all.data['mcpServers'] ?? all.data['servers']
  const servers = Object.entries(inside === undefined ? all.data : z.record(z.string(), z.unknown()).catch({}).parse(inside)).map(([name, raw]) => ({
    name: named(name),
    server: ServerSchema.safeParse(raw).data,
  }))
  return servers.length > 0 && servers.every((s): s is NamedServer => s.server !== undefined) ? servers : null
}

const SECRET = /((?:key|token|secret|password|auth)[\w-]*(?:=|\s+))\S+/gi
export const whereOf = (server: Server): string => {
  if ('command' in server) return [server.command, ...server.args].join(' ').replace(SECRET, '$1••••')
  const { origin, pathname } = new URL(server.url)
  return `${origin}${pathname === '/' ? '' : pathname}`
}
