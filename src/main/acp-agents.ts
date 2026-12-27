import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  accessSync,
  chmodSync,
  constants,
  createWriteStream,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  closeSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { app, shell } from 'electron'
import { z } from 'zod'
import {
  binOf,
  readRegistry,
  TRIED,
  AgentModelSchema,
  modelOf,
  type AgentModel,
  type AgentStatus,
  type ListedAgent,
  type RegistryAgent,
} from '../shared/agents.js'
import { env, GROUP, rpc, RpcError, stopper, type Rpc } from './agent-process.js'
import { writeJsonAtomic } from './project-store.js'

// The agents of the Agent Client Protocol registry (https://agentclientprotocol.com): one list and one protocol that
// Zed and the JetBrains editors use too. An agent the user already has is used as it is; another is downloaded from
// where its maker publishes it into ForeLens's own data folder. Which model an agent thinks with, and on whose account
// or key, is between the user and that agent.
const REGISTRY = 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json'
// Another address of the list can be given, for a network that keeps its own copy, and for tests.
const PLATFORM = `${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}`
const home = (...path: string[]): string => join(app.getPath('userData'), 'agents', ...path)

const LaunchSchema = z.object({ version: z.string(), command: z.string(), args: z.array(z.string()), env: z.record(z.string(), z.string()) })
type Launch = z.infer<typeof LaunchSchema>
const readJson = (path: string): unknown => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

async function download(url: string, what: string): Promise<Response> {
  const response = await fetch(url).catch((error: unknown) => {
    throw new Error(`${what}: ${error instanceof Error ? ((error.cause as Error | undefined)?.message ?? error.message) : String(error)}`)
  })
  if (!response.ok) throw new Error(`${what}: ${response.status} ${response.statusText}`)
  return response
}

let registry: Promise<RegistryAgent[]> | null = null
// The list as published now; without a network, the one read last.
function agents(): Promise<RegistryAgent[]> {
  registry ??= (async () => {
    const saved = home('registry.json')
    try {
      const raw: unknown = await (await fetch(process.env['FORELENS_AGENT_REGISTRY'] ?? REGISTRY, { signal: AbortSignal.timeout(15_000) })).json()
      const list = readRegistry(raw, PLATFORM)
      mkdirSync(home(), { recursive: true })
      writeJsonAtomic(saved, raw)
      return list
    } catch (error) {
      registry = null
      const raw = readJson(saved)
      if (raw === null) throw error
      return readRegistry(raw, PLATFORM)
    }
  })()
  return registry
}
async function agentOf(id: string): Promise<RegistryAgent> {
  const agent = (await agents()).find((a) => a.id === id)
  if (!agent) throw new Error(`${id} is not in the list of agents`)
  return agent
}

// What the agents published on npm call their own command, when it is not the agent's id.
const COMMANDS: Record<string, string> = {
  'codebuddy-code': 'codebuddy',
  deepagents: 'deepagents-acp',
  dirac: 'dirac',
  'factory-droid': 'droid',
  'github-copilot-cli': 'copilot',
  'grok-build': 'grok',
  'kimi-code': 'kimi',
  'minimax-code': 'code-acp',
  qoder: 'qodercli',
  'qwen-code': 'qwen',
  'fast-agent': 'fast-agent-acp',
}
function onPath(command: string): string | null {
  for (const dir of (env()['PATH'] ?? '').split(delimiter)) {
    const path = join(dir, process.platform === 'win32' ? `${command}.exe` : command)
    try {
      accessSync(path, constants.X_OK)
      if (dir && statSync(path).isFile()) return path
    } catch {
      // Not in this folder.
    }
  }
  return null
}

// How to start an agent: the one ForeLens installed, or the user's own.
function launchOf(agent: RegistryAgent): Launch | null {
  const installed = LaunchSchema.safeParse(readJson(home(agent.id, 'installed.json'))).data
  if (installed && existsSync(installed.command)) return installed
  const { npx, uvx } = agent.distribution
  const binary = agent.distribution.binary?.[PLATFORM]
  const own = onPath(binary ? basename(binary.cmd).replace(/\.exe$/, '') : (COMMANDS[agent.id] ?? agent.id))
  const how = binary ?? npx ?? uvx
  return own && how ? { version: '', command: own, args: how.args, env: how.env } : null
}

export async function listAgents(): Promise<ListedAgent[]> {
  return (await agents()).map((a) => ({
    id: a.id,
    name: a.name,
    description: a.description,
    license: a.license,
    tried: TRIED.has(a.id),
    found: launchOf(a) !== null,
  }))
}
export const agentName = async (id: string): Promise<string> => (await agentOf(id)).name

export interface Preparing {
  // How much of the present download is there, in per cent.
  percent: number | null
  stop: AbortController
}

const sh = (command: string, args: string[], by: Preparing, extra: NodeJS.ProcessEnv = {}): Promise<void> =>
  new Promise((done, failed) => {
    execFile(command, args, { env: { ...env(), ...extra }, signal: by.stop.signal, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) =>
      error ? failed(new Error(`${stdout}\n${stderr}`.trim().slice(-600) || error.message)) : done(),
    )
  })

// Downloads a file, checks it against its published checksum and unpacks it into `dir`. A download that is not an
// archive is the program itself, put at `cmd`.
async function unpack(url: string, sha256: string | undefined, dir: string, cmd: string, by: Preparing): Promise<void> {
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `.download-${randomUUID()}`)
  try {
    const response = await fetch(url, { signal: by.stop.signal })
    if (!response.ok || !response.body) throw new Error(`${url}: ${response.status} ${response.statusText}`)
    const size = Number(response.headers.get('content-length')) || 0
    const hash = createHash('sha256')
    let got = 0
    const body = Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0])
    body.on('data', (chunk: Buffer) => {
      hash.update(chunk)
      got += chunk.length
      by.percent = size ? Math.floor((got / size) * 100) : null
    })
    await pipeline(body, createWriteStream(file))
    by.percent = null
    if (sha256 && hash.digest('hex') !== sha256.toLowerCase()) throw new Error(`${url}: the file does not match its published checksum`)
    // The tar of macOS and Windows reads zip files too.
    const zipped = process.platform === 'linux' && readFileSync(file).subarray(0, 2).toString() === 'PK'
    const unpacked = await sh(zipped ? 'unzip' : 'tar', zipped ? ['-q', '-o', file, '-d', dir] : ['-xf', file, '-C', dir], by).then(
      () => true,
      () => false,
    )
    if (!unpacked) {
      if (/\.(zip|tgz|tbz2|tar\.\w+)$/.test(new URL(url).pathname)) throw new Error(`${url}: the file could not be unpacked`)
      renameSync(file, inside(dir, cmd))
    }
  } finally {
    by.percent = null
    rmSync(file, { force: true })
  }
}
// A path the registry names, which has to stay in the agent's own folder.
function inside(dir: string, path: string): string {
  const full = resolve(dir, path)
  const from = relative(dir, full)
  if (from.startsWith('..') || isAbsolute(from)) throw new Error(`${path} lies outside the agent's folder`)
  return full
}

// Agents published on npm run on Node.js and get one from ForeLens, so that they work on a computer without it, or with
// a version too old for them.
async function installNode(by: Preparing): Promise<{ node: string; npm: string }> {
  const dir = home('.node')
  const at = (root: string): { node: string; npm: string } =>
    process.platform === 'win32'
      ? { node: join(root, 'node.exe'), npm: join(root, 'node_modules/npm/bin/npm-cli.js') }
      : { node: join(root, 'bin/node'), npm: join(root, 'lib/node_modules/npm/bin/npm-cli.js') }
  const ready = z.object({ root: z.string() }).safeParse(readJson(join(dir, 'installed.json'))).data
  if (ready && existsSync(at(ready.root).node)) return at(ready.root)
  const base = 'https://nodejs.org/dist/latest-v24.x'
  const sums = await (await download(`${base}/SHASUMS256.txt`, 'Node.js')).text()
  const name = `${process.platform === 'win32' ? 'win' : process.platform}-${process.arch}.${process.platform === 'win32' ? 'zip' : 'tar.gz'}`
  const [, sha, file] = sums.match(new RegExp(`^(\\w{64}) +(node-v[\\d.]+-${name.replaceAll('.', '\\.')})$`, 'm')) ?? []
  if (!sha || !file) throw new Error(`there is no Node.js for ${PLATFORM}`)
  await unpack(`${base}/${file}`, sha, dir, '', by)
  const root = join(dir, file.replace(/\.(zip|tar\.gz)$/, ''))
  writeJsonAtomic(join(dir, 'installed.json'), { root })
  return at(root)
}

// Agents published for Python are installed by uv, which brings the Python they need.
async function installUv(by: Preparing): Promise<string> {
  const dir = home('.uv')
  const path = join(dir, process.platform === 'win32' ? 'uv.exe' : 'uv')
  if (existsSync(path)) return path
  const [cpu, system] = [
    process.arch === 'arm64' ? 'aarch64' : 'x86_64',
    { darwin: 'apple-darwin.tar.gz', win32: 'pc-windows-msvc.zip' }[process.platform as string] ?? 'unknown-linux-gnu.tar.gz',
  ]
  const url = `https://github.com/astral-sh/uv/releases/latest/download/uv-${cpu}-${system}`
  const sha = (await (await download(`${url}.sha256`, 'uv')).text()).match(/\w{64}/)?.[0]
  await unpack(url, sha, dir, '', by)
  // The archives of macOS and Linux hold a folder.
  const inner = join(dir, `uv-${cpu}-${system}`.replace(/\.(zip|tar\.gz)$/, ''), 'uv')
  if (existsSync(inner)) renameSync(inner, path)
  return path
}

// Agents installed at the same time wait for the one runtime.
function once<T>(work: (by: Preparing) => Promise<T>): (by: Preparing) => Promise<T> {
  let going: Promise<T> | null = null
  return (by) => (going ??= work(by).finally(() => (going = null)))
}
const node = once(installNode)
const uv = once(installUv)

export async function installAgent(id: string, by: Preparing): Promise<void> {
  const agent = await agentOf(id)
  const { npx, uvx } = agent.distribution
  const binary = agent.distribution.binary?.[PLATFORM]
  const dir = home(id, agent.version)
  rmSync(dir, { recursive: true, force: true })
  let launch: Launch
  if (binary) {
    await unpack(binary.archive, binary.sha256, dir, binary.cmd, by)
    const command = inside(dir, binary.cmd)
    if (process.platform !== 'win32') chmodSync(command, 0o755)
    launch = { version: agent.version, command, args: binary.args, env: binary.env }
  } else if (npx) {
    const js = await node(by)
    mkdirSync(dir, { recursive: true })
    const PATH = [dirname(js.node), env()['PATH']].join(delimiter)
    await sh(js.node, [js.npm, 'install', '--prefix', dir, '--no-audit', '--no-fund', '--loglevel=error', npx.package], by, { PATH })
    const name = npx.package.replace(/(?<=.)@.*$/, '')
    const root = join(dir, 'node_modules', name)
    const bin = binOf(name, z.object({ bin: z.union([z.string(), z.record(z.string(), z.string())]) }).parse(readJson(join(root, 'package.json'))).bin)
    if (!bin) throw new Error(`${npx.package} has no command`)
    const path = inside(root, bin)
    launch = {
      version: agent.version,
      ...(isScript(path) ? { command: js.node, args: [path, ...npx.args] } : { command: path, args: npx.args }),
      env: { ...npx.env, PATH },
    }
  } else {
    const bin = join(dir, 'bin')
    const pack = uvx!.package
    const extra = { UV_TOOL_DIR: join(dir, 'tools'), UV_TOOL_BIN_DIR: bin, UV_PYTHON_INSTALL_DIR: home('.python') }
    await sh(await uv(by), ['tool', 'install', '--force', '--managed-python', pack], by, extra)
    launch = { version: agent.version, command: join(bin, pack.replace(/[=<>~@].*$/, '')), args: uvx!.args, env: uvx!.env }
  }
  if (!existsSync(launch.command)) throw new Error(`${agent.name}: ${launch.command} is missing after the installation`)
  writeJsonAtomic(home(id, 'installed.json'), launch)
  forgetReady(id)
}
function isScript(path: string): boolean {
  const head = Buffer.alloc(64)
  const file = openSync(path, 'r')
  readSync(file, head, 0, 64, 0)
  closeSync(file)
  return /\.[cm]?js$/.test(path) || /^#!.*\bnode\b/.test(head.toString('latin1'))
}

const MethodSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string().default('agent'),
  args: z.array(z.string()).default([]),
  env: z.record(z.string(), z.string()).default({}),
})
export interface Connection {
  child: ChildProcess
  io: Rpc
  capabilities: { loadSession?: boolean; sessionCapabilities?: { resume?: unknown; systemPrompt?: unknown; additionalDirectories?: unknown } }
  methods: z.infer<typeof MethodSchema>[]
  stop(): void
}

// Starts an agent and greets it.
export async function connect(id: string, cwd: string, on: Parameters<typeof rpc>[1]): Promise<Connection> {
  const launch = launchOf(await agentOf(id))
  if (!launch) throw new Error(`${id} is not installed`)
  const child = spawn(launch.command, launch.args, { cwd, env: { ...env(), ...launch.env }, stdio: ['pipe', 'pipe', 'pipe'], ...GROUP })
  const stop = stopper(child)
  const io = rpc(child, on)
  const late = setTimeout(stop, 60_000)
  try {
    const hello = await io.request('initialize', {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false, auth: { terminal: process.platform === 'darwin' } },
      clientInfo: { name: 'forelens', title: 'ForeLens', version: app.getVersion() },
    })
    if (hello['protocolVersion'] !== 1)
      throw new Error(`it speaks version ${String(hello['protocolVersion'])} of the Agent Client Protocol, and ForeLens version 1`)
    const methods = z
      .array(z.unknown())
      .catch([])
      .parse(hello['authMethods'])
      .flatMap((m) => MethodSchema.safeParse(m).data ?? [])
      .filter((m) => m.type === 'agent' || (m.type === 'terminal' && process.platform === 'darwin'))
    return { child, io, capabilities: (hello['agentCapabilities'] ?? {}) as Connection['capabilities'], methods, stop }
  } catch (error) {
    stop()
    throw error
  } finally {
    clearTimeout(late)
  }
}
export const AUTH_REQUIRED = -32000
export const needsSignIn = (error: unknown): boolean => error instanceof RpcError && error.code === AUTH_REQUIRED

// What asking an agent for a session showed. Asking leaves an empty session with some agents, so what it showed is kept
// until a sign-in, an installation or a run says otherwise.
interface Known {
  loggedIn: boolean
  methods: { id: string; name: string }[]
  problem: string | null
  model: AgentModel | null
}
// The looks going on now.
const known = new Map<string, Promise<Known>>()
const ReadySchema = z.object({ model: AgentModelSchema.nullable() })
const readyFile = (id: string): string => home(id, 'ready.json')
const readReady = (id: string): z.infer<typeof ReadySchema> | undefined => ReadySchema.safeParse(readJson(readyFile(id))).data
export const forgetReady = (id: string): void => rmSync(readyFile(id), { force: true })

const pickedFile = (id: string): string => home(id, 'model.json')
const pickedModel = (id: string, model: AgentModel): string => {
  const picked = z.string().safeParse(readJson(pickedFile(id))).data
  return picked !== undefined && model.choices.some((c) => c.value === picked) ? picked : model.current
}
export function pickModel(id: string, value: string): void {
  mkdirSync(home(id), { recursive: true })
  writeJsonAtomic(pickedFile(id), value)
}
// Notes that an agent opened a session, and has it work with the model the user picked for it.
export async function opened(id: string, io: Rpc, sessionId: string, session: Record<string, unknown>): Promise<void> {
  const model = modelOf(session)
  mkdirSync(home(id), { recursive: true })
  writeJsonAtomic(readyFile(id), { model: model ?? readReady(id)?.model ?? null })
  if (model && pickedModel(id, model) !== model.current)
    await io.request('session/set_config_option', { sessionId, configId: model.option, value: pickedModel(id, model) })
}

async function look(id: string): Promise<Known> {
  const ready = readReady(id)
  if (ready) return { loggedIn: true, methods: [], problem: null, model: ready.model && { ...ready.model, current: pickedModel(id, ready.model) } }
  const cwd = home('.empty')
  mkdirSync(cwd, { recursive: true })
  let agent: Connection
  try {
    agent = await connect(id, cwd, { notification: () => undefined })
  } catch (error) {
    return { loggedIn: false, methods: [], problem: error instanceof Error ? error.message : String(error), model: null }
  }
  const late = setTimeout(agent.stop, 60_000)
  const methods = agent.methods.map(({ id: method, name }) => ({ id: method, name }))
  try {
    const session = await agent.io.request('session/new', { cwd, mcpServers: [] })
    await opened(id, agent.io, session['sessionId'] as string, session)
    return await look(id)
  } catch (error) {
    return { loggedIn: false, methods, problem: needsSignIn(error) ? null : error instanceof Error ? error.message : String(error), model: null }
  } finally {
    clearTimeout(late)
    agent.stop()
  }
}
export async function acpStatus(id: string): Promise<Omit<AgentStatus, 'busy' | 'percent'>> {
  const agent = await agentOf(id)
  const launch = launchOf(agent)
  if (!launch) return { installed: false, loggedIn: false, methods: [], problem: null, model: null, outdated: false, terminal: false }
  let found = known.get(id)
  if (!found) known.set(id, (found = look(id).finally(() => known.delete(id))))
  return {
    installed: true,
    outdated: launch.version !== '' && launch.version !== agent.version,
    terminal: process.platform === 'darwin' && ownArgs(agent).length > 0,
    ...(await found),
  }
}

// Signs in the way the user picked: the agent opens the browser itself, or asks its questions in a terminal window.
export async function signIn(id: string, methodId: string | undefined, by: Preparing): Promise<void> {
  const cwd = home('.empty')
  mkdirSync(cwd, { recursive: true })
  const agent = await connect(id, cwd, { notification: () => undefined })
  const stop = (): void => agent.stop()
  by.stop.signal.addEventListener('abort', stop)
  try {
    const method = agent.methods.find((m) => m.id === methodId) ?? agent.methods[0]
    if (!method) throw new Error('the agent offers no way to sign in from here; sign in to it in a terminal')
    if (method.type === 'terminal') await inTerminal(launchOf(await agentOf(id))!, method, by)
    else await agent.io.request('authenticate', { methodId: method.id })
  } finally {
    stop()
    forgetReady(id)
  }
}
// An agent that is told to speak the protocol by an argument shows its own screen without it.
const ownArgs = (agent: RegistryAgent): string[] => (agent.distribution.binary?.[PLATFORM] ?? agent.distribution.npx ?? agent.distribution.uvx)!.args
export async function openInTerminal(id: string): Promise<void> {
  const agent = await agentOf(id)
  const launch = launchOf(agent)
  if (!launch) throw new Error(`${agent.name} is not installed`)
  const by: Preparing = { percent: null, stop: new AbortController() }
  // The user may sign in there, or out, and other models come with another account.
  await inTerminal({ ...launch, args: launch.args.slice(0, launch.args.length - ownArgs(agent).length) }, { args: [], env: {} }, by).finally(() =>
    forgetReady(id),
  )
}
const quoted = (word: string): string => `'${word.replaceAll("'", `'\\''`)}'`
async function inTerminal(launch: Launch, method: { args: string[]; env: Record<string, string> }, by: Preparing): Promise<void> {
  const script = home(`.sign-in-${randomUUID()}.command`)
  const result = `${script}.exit`
  const words = [...Object.entries({ ...launch.env, ...method.env }).map(([k, v]) => `${k}=${v}`), launch.command, ...launch.args, ...method.args]
    .map(quoted)
    .join(' ')
  writeFileSync(script, `#!/bin/zsh -il\ncd ~\nenv ${words}\necho $? > ${quoted(result)}\nexit\n`, { mode: 0o700 })
  try {
    const why = await shell.openPath(script)
    if (why) throw new Error(why)
    while (!existsSync(result) || !readFileSync(result, 'utf8').trim()) {
      by.stop.signal.throwIfAborted()
      await new Promise((next) => setTimeout(next, 500))
    }
    const code = readFileSync(result, 'utf8').trim()
    if (code !== '0') throw new Error(`the sign-in in the terminal ended with ${code}`)
  } finally {
    rmSync(script, { force: true })
    rmSync(result, { force: true })
  }
}
