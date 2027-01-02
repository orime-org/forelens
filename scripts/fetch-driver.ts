// Fetches the driver that lets agents operate other software (cua-driver, MIT) into vendor/cua-driver/, which is not
// kept in the repository. The version and what its archives must be are fixed here.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const VERSION = '0.91.1'
const FROM = `https://github.com/trycua/cua/releases/download/cua-driver-rs-v${VERSION}`
const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64'
// The program by itself, and the archive that carries its licences.
const ARCHIVES = {
  binary: {
    sha256: {
      arm64: 'c8982804785d47d4fbcdf7e15a3b8aa0bcedbf57b6287960ba71fd7126a1ca7b',
      x86_64: 'c48f8ffb4b5a76217c7b80248504420225dd7b7ce0fdca6f0a1c204f548fa987',
    },
    files: ['cua-driver'],
  },
  cli: {
    sha256: {
      arm64: '3f7c9eeb1759c9cf76c4a233911fd4a4811983664dbfe4600ba3f75ea2e63470',
      x86_64: '557e1ec8648dfac85b4cf3afd4b32a5985006b176e6899ba2af30537bd26fd5d',
    },
    files: ['LICENSE', 'THIRD_PARTY_NOTICES.md'],
  },
}
export const DRIVER_DIR = join(import.meta.dirname, '../vendor/cua-driver')

export async function fetchDriver(): Promise<void> {
  const kept = join(DRIVER_DIR, 'version')
  if (existsSync(kept) && readFileSync(kept, 'utf8') === VERSION) return
  const work = mkdtempSync(join(tmpdir(), 'forelens-driver-'))
  try {
    rmSync(DRIVER_DIR, { recursive: true, force: true })
    mkdirSync(DRIVER_DIR, { recursive: true })
    const fetched = Object.entries(ARCHIVES).map(async ([kind, { sha256, files }]) => {
      const name = `cua-driver-rs-${VERSION}-darwin-${arch}-${kind}`
      const answer = await fetch(`${FROM}/${name}.tar.gz`)
      if (!answer.ok) throw new Error(`${name}: ${answer.status}`)
      const bytes = Buffer.from(await answer.arrayBuffer())
      if (createHash('sha256').update(bytes).digest('hex') !== sha256[arch]) throw new Error(`${name} is not the archive it should be`)
      const archive = join(work, `${kind}.tar.gz`)
      const into = join(work, kind)
      mkdirSync(into)
      writeFileSync(archive, bytes)
      execFileSync('tar', ['-xzf', archive, '-C', into])
      for (const file of files) cpSync(join(into, kind === 'cli' ? name : '', file), join(DRIVER_DIR, file))
    })
    await Promise.all(fetched)
    writeFileSync(kept, VERSION)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await fetchDriver()
