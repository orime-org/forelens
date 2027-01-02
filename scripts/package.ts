// Builds the app and packages it for the system this runs on: `pnpm package` writes the app itself into release/ (on
// macOS as release/ForeLens.app), `pnpm package --installers` what users download. The main process bundles every package
// it imports (electron.vite.config.ts), so the app carries out/ and the notices, and no node_modules.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'electron-builder'
import { DRIVER_DIR, fetchDriver } from './fetch-driver.ts'

const root = join(import.meta.dirname, '..')
const release = join(root, 'release')
const installers = process.argv.includes('--installers')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const electron = join(root, 'node_modules/electron')
// The driver for operating other software is published for Apple silicon.
const withDriver = process.platform === 'darwin' && process.arch === 'arm64'

if (withDriver) await fetchDriver()
execFileSync('pnpm', ['-s', 'build'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })

const work = mkdtempSync(join(tmpdir(), 'forelens-package-'))
try {
  const stage = join(work, 'app')
  const out = join(work, 'release')
  cpSync(join(root, 'out'), join(stage, 'out'), { recursive: true })
  for (const file of ['LICENSE', 'NOTICE', 'THIRD-PARTY-NOTICES']) cpSync(join(root, file), join(stage, file))
  const { name, productName, version, license, main, type } = pkg
  writeFileSync(
    join(stage, 'package.json'),
    JSON.stringify(
      {
        name,
        productName,
        version,
        license,
        main,
        type,
        description: 'Plan the shots of a film in 3D before generating the video',
        homepage: 'https://github.com/orime-org/forelens',
        author: 'Orime, Inc.',
      },
      null,
      2,
    ),
  )
  await build({
    projectDir: stage,
    dir: !installers,
    config: {
      appId: 'ai.orime.forelens',
      productName,
      electronVersion: JSON.parse(readFileSync(join(electron, 'package.json'), 'utf8')).version,
      // The one the install step has put there, for this system.
      electronDist: join(electron, 'dist'),
      directories: { output: out },
      files: ['**/*'],
      npmRebuild: false,
      // With a GitHub token around it would publish, and ask which repository.
      publish: null,
      // The usual one starts only where libfuse2 is installed, which Ubuntu no longer does.
      toolsets: { appimage: '1.0.3' },
      artifactName: '${productName}-${version}-${os}-${arch}.${ext}',
      // A program cannot be started from inside the archive.
      ...(withDriver ? { extraResources: [{ from: DRIVER_DIR, to: 'cua-driver' }] } : {}),
      // Signed without an identity until there is a certificate; Apple silicon starts nothing that is not signed at all.
      mac: { target: ['dmg'], category: 'public.app-category.video', identity: '-', hardenedRuntime: false },
      win: { target: ['nsis'] },
      nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true },
      // Without a font that has them, Chinese, Japanese and Korean are shown as boxes.
      deb: { recommends: ['fonts-noto-cjk'] },
      linux: { target: ['AppImage', 'deb'], category: 'AudioVideo', maintainer: 'Orime, Inc. <https://github.com/orime-org/forelens/issues>' },
    },
  })
  mkdirSync(release, { recursive: true })
  const made = installers
    ? readdirSync(out).filter((f) => f.startsWith(`${productName}-`) && !f.endsWith('.blockmap'))
    : readdirSync(out, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? [process.platform === 'darwin' ? join(e.name, `${productName}.app`) : e.name] : [],
      )
  for (const file of made) {
    const to = join(release, file.split(/[\\/]/).at(-1)!)
    rmSync(to, { recursive: true, force: true })
    // Copied with its links as they are: a Mac app whose links are followed is no longer the one that was signed.
    cpSync(join(out, file), to, { recursive: true, verbatimSymlinks: true })
    console.log(to)
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}
