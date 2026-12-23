// Builds the app and packages it as release/ForeLens.app (macOS, Apple silicon). The main process bundles every package
// it imports (electron.vite.config.ts), so the app carries out/ and the notices, and no node_modules. The open-source
// Codex goes into its resources as a program of its own (src/main/builtin-codex.ts).
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { packager } from '@electron/packager'

const root = join(import.meta.dirname, '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const electronVersion: string = JSON.parse(readFileSync(join(root, 'node_modules/electron/package.json'), 'utf8')).version

execFileSync('pnpm', ['-s', 'build'], { cwd: root, stdio: 'inherit' })

const work = mkdtempSync(join(tmpdir(), 'forelens-package-'))
const stage = join(work, 'app')
cpSync(join(root, 'out'), join(stage, 'out'), { recursive: true })
for (const file of ['LICENSE', 'NOTICE', 'THIRD-PARTY-NOTICES']) cpSync(join(root, file), join(stage, file))
const { name, productName, version, license, main, type } = pkg
writeFileSync(join(stage, 'package.json'), JSON.stringify({ name, productName, version, license, main, type }, null, 2))

// Codex with the search tool it calls; its voice parts are of no use here.
const codexPackage = createRequire(createRequire(join(root, 'package.json')).resolve('@openai/codex/package.json')).resolve('@openai/codex-darwin-arm64/package.json')
const codex = join(work, 'codex')
for (const part of ['bin', 'codex-path', 'codex-package.json']) cpSync(join(dirname(codexPackage), 'vendor/aarch64-apple-darwin', part), join(codex, part), { recursive: true })

const [built] = await packager({ dir: stage, name: productName, platform: 'darwin', arch: 'arm64', electronVersion, out: join(work, 'out'), asar: true, extraResource: [codex], prune: false, overwrite: true })
if (!built) throw new Error('electron packager wrote no app')
const app = join(root, 'release', `${productName}.app`)
rmSync(app, { recursive: true, force: true })
execFileSync('ditto', [join(built, `${productName}.app`), app])
rmSync(work, { recursive: true, force: true })
console.log(app)
