import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import { GATEWAY, listModels } from './gateway.js'
import { loadGatewayKey } from './gateway-key.js'
import { loadSettings } from './settings.js'

// The agent that comes with ForeLens: OpenAI's open-source Codex (Apache-2.0), unchanged and at the version in
// package.json, thinking with a model of the gateway on the user's key. It keeps its settings and conversations in
// ForeLens's own folder, apart from the user's ~/.codex.
export interface Builtin {
  home: string
  key: string
  model: string
  // How much the model reads at once; Codex sums a conversation up before it grows past that.
  contextLength?: number
}

export async function builtinFor(userData: string): Promise<Builtin | undefined> {
  const key = loadGatewayKey(userData)
  if (!key) return undefined
  const home = join(userData, 'codex')
  mkdirSync(home, { recursive: true })
  const model = loadSettings(userData).agentModel
  const contextLength = (await listModels().catch(() => [])).find((m) => m.id === model)?.context_length
  return { home, key, model, ...(contextLength ? { contextLength } : {}) }
}

const TRIPLE = `${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}-${process.platform === 'darwin' ? 'apple-darwin' : process.platform === 'win32' ? 'pc-windows-msvc' : 'unknown-linux-musl'}`
// The packaged app carries the program's folder in its resources (scripts/package.ts); in development it is where the
// package manager put it.
function programFolder(): string {
  if (app.isPackaged) return join(process.resourcesPath, 'codex')
  const codex = createRequire(join(app.getAppPath(), 'package.json')).resolve('@openai/codex/package.json')
  return join(dirname(createRequire(codex).resolve(`@openai/codex-${process.platform}-${process.arch}/package.json`)), 'vendor', TRIPLE)
}

// The system, and where Homebrew and Apple's developer tools (python3, git) are installed.
const READABLE = [':minimal', '/opt/homebrew', '/usr/local', '/Library/Developer']
const KEY_VAR = 'FORELENS_GATEWAY_KEY'
export function builtinCodex({ home, key, model, contextLength }: Builtin): { command: string; args: string[]; env: Record<string, string> } {
  const config = {
    model: JSON.stringify(model),
    ...(contextLength ? { model_context_window: String(contextLength) } : {}),
    model_provider: '"orime"',
    'model_providers.orime.name': '"Orime"',
    'model_providers.orime.base_url': `"${GATEWAY}/v1"`,
    'model_providers.orime.env_key': `"${KEY_VAR}"`,
    'model_providers.orime.wire_api': '"responses"',
    // The gateway runs no tools; ForeLens gives this agent its own (web.ts).
    web_search: '"disabled"',
    // The agent reads and writes the project folder, and reads what its commands run on; the user's other files and the
    // network are closed to it.
    default_permissions: '"project"',
    'permissions.project.filesystem': `{${READABLE.map((dir) => `"${dir}" = "read"`).join(', ')}, ":tmpdir" = "write", ":project_roots" = { "." = "write" }}`,
    // The agent's commands do not get to see the key.
    'shell_environment_policy.exclude': `["${KEY_VAR}"]`,
  }
  return { command: join(programFolder(), 'bin', process.platform === 'win32' ? 'codex.exe' : 'codex'), args: Object.entries(config).flatMap(([k, v]) => ['-c', `${k}=${v}`]), env: { CODEX_HOME: home, [KEY_VAR]: key } }
}
