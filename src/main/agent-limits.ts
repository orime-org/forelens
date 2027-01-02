import { existsSync, readdirSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, dirname, join, sep } from 'node:path'
import { env } from './agent-process.js'
import type { WindowsSandbox } from './codex-sandbox.js'

// What the commands of the crew's programs can reach: the network, and of the user's own files only the project
// folder, where every file the user gives is copied to. Without this, a web page or a script an agent reads could have
// it send any file of the user's away.

const under = (path: string, folder: string): boolean => path === folder || path.startsWith(folder + sep)

// Folders in the user's home that hold programs, by where the PATH finds them, such as ~/.local for ~/.local/bin; on
// Windows, where programs lie beside what other software keeps, only the folder itself. Codex starts itself again inside
// its own limits, so it has to be able to read where it is installed.
const programFolders = (home: string): string[] =>
  [
    ...new Set([
      ...(env()['PATH'] ?? '')
        .split(delimiter)
        .filter((d) => d !== home && under(d, home))
        .map((d) => (process.platform === 'win32' || dirname(d) === home ? d : dirname(d))),
      join(process.env['CODEX_HOME'] ?? join(home, '.codex'), 'packages'),
    ]),
  ].filter((d) => existsSync(d))

// ponytail: Codex checks every closed path on every command (0.4 s for 200, over a second for 300). Past that the home
// folder is closed as one, where programs that look at each folder above the project, such as Node running a file, fail.
// Linux takes two thousandths of a second for each, and there a Codex installed in the home folder could then run nothing at all.
const MOST_CLOSED = process.platform === 'linux' ? 1000 : 300

// Everything beside the ways from `folder` down to what stays open, so the folders on the way can still be looked at: on
// Linux nothing inside a closed folder can be opened again.
function beside(folder: string, open: string[]): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((e) => {
    const path = join(folder, e.name)
    if (e.isSymbolicLink() || open.includes(path)) return []
    return open.some((o) => under(o, path)) ? beside(path, open) : [path]
  })
}

// Codex takes a path with one of these signs for a pattern, which covers a folder but not what is in it,
// and which can only be closed; the project itself therefore goes by Codex's own name for the working folder.
const literally = (path: string): string[] => {
  const pattern = path.replace(/[*?[\]]/g, '[$&]')
  return pattern === path ? [path] : [pattern, `${pattern}/**`]
}

// Which paths Codex's commands can write, read or not touch; whatever is not named they can read.
export function codexPaths(project: string, home = homedir()): Record<string, 'write' | 'read' | 'deny'> {
  const programs = programFolders(home)
  const closed = [home, '/Volumes', '/media', '/mnt']
    .filter((d) => existsSync(d) && !under(d, project))
    .flatMap((d) => {
      const paths = under(project, d) ? beside(d, [project, ...programs]) : [d]
      return paths.length > MOST_CLOSED ? [d] : paths
    })
  return {
    ...Object.fromEntries(closed.flatMap(literally).map((p) => [p, 'deny' as const])),
    ...Object.fromEntries(programs.filter((p) => literally(p).length === 1).map((p) => [p, 'read' as const])),
    ':workspace_roots': 'write',
  }
}

// Its weaker sandbox on Windows refuses to run anything once a path is closed to reading.
export function codexLimits(project: string, sandbox: WindowsSandbox | null): string[] {
  const paths = sandbox === 'unelevated' ? {} : codexPaths(project)
  const table = Object.entries(paths).map(([path, access]) => `${JSON.stringify(path)}="${access}"`)
  return [
    'default_permissions="forelens"',
    'permissions.forelens.extends=":workspace"',
    'permissions.forelens.network.enabled=true',
    ...(sandbox ? [`windows.sandbox="${sandbox}"`] : []),
    ...(table.length > 0 ? [`permissions.forelens.filesystem={${table.join(',')}}`] : []),
  ].flatMap((c) => ['-c', c])
}

// Claude Code has no sandbox for commands on Windows; there its file tools keep to the project and commands go by the
// user's own settings.
export const claudeLimits = (): string =>
  JSON.stringify({
    permissions: { blockReadsOutsideWorkingDirectories: true, blockWritesOutsideWorkingDirectories: true },
    ...(process.platform === 'win32'
      ? {}
      : {
          sandbox: {
            enabled: true,
            autoAllowBashIfSandboxed: true,
            allowUnsandboxedCommands: false,
            network: { allowedDomains: ['*'] },
            filesystem: { allowRead: programFolders(homedir()), allowWrite: [tmpdir()] },
          },
        }),
  })
