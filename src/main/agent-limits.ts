import { existsSync, readdirSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, dirname, join, sep } from 'node:path'
import { env } from './agent-process.js'

// What the commands of the crew's programs can reach: the network, and of the user's own files only the project
// folder, where every file the user gives is copied to. Without this, a web page or a script an agent reads could have
// it send any file of the user's away.

const under = (path: string, folder: string): boolean => path === folder || path.startsWith(folder + sep)

// Folders in the user's home that hold programs, by where the PATH finds them, such as ~/.local for ~/.local/bin. Codex
// starts itself again inside its own limits, so it has to be able to read where it is installed.
const programFolders = (home: string): string[] =>
  [
    ...new Set([
      ...(env()['PATH'] ?? '')
        .split(delimiter)
        .filter((d) => d !== home && under(d, home))
        .map((d) => (dirname(d) === home ? d : dirname(d))),
      join(process.env['CODEX_HOME'] ?? join(home, '.codex'), 'packages'),
    ]),
  ].filter((d) => existsSync(d))

// ponytail: Codex checks every closed path on every command (0.4 s for 200, over a second for 300). Past that the home
// folder is closed as one, where programs that look at each folder above the project, such as Node running a file, fail.
const MOST_CLOSED = 300

// Everything beside the way from `folder` down to the project, so the folders on the way can still be looked at.
function beside(folder: string, project: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((e) => {
    const path = join(folder, e.name)
    if (e.isSymbolicLink() || path === project) return []
    return under(project, path) ? beside(path, project) : [path]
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
      const paths = under(project, d) ? beside(d, project).filter((p) => !programs.includes(p)) : [d]
      return paths.length > MOST_CLOSED ? [d] : paths
    })
  return {
    ...Object.fromEntries(closed.flatMap(literally).map((p) => [p, 'deny' as const])),
    ...Object.fromEntries(programs.filter((p) => literally(p).length === 1).map((p) => [p, 'read' as const])),
    ':workspace_roots': 'write',
  }
}

// ponytail: on Windows Codex cannot hold every such rule, so its commands read there what the user can.
export function codexLimits(project: string): string[] {
  const paths = process.platform === 'win32' ? {} : codexPaths(project)
  const table = Object.entries(paths).map(([path, access]) => `${JSON.stringify(path)}="${access}"`)
  return [
    'default_permissions="forelens"',
    'permissions.forelens.extends=":workspace"',
    'permissions.forelens.network.enabled=true',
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
