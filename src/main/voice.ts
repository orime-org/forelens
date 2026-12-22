import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { encodeWav, SoundSchema } from '../shared/sound.js'
import { writeFileAtomic, writeJsonAtomic } from './project-store.js'

// A line of dialogue or narration read out by the computer's own voices, so the previz speaks before any voice is
// generated: free, and in place a second after the line is written.
export const SpokenLineSchema = SoundSchema.pick({ speaker: true, voice: true }).extend({ text: z.string().min(1).max(2000) })
export type SpokenLine = z.infer<typeof SpokenLineSchema>

// The voices macOS carries in every language ForeLens is written in, and the ones it has for a single language.
const VOICES = { male: ['Reed', 'Eddy', 'Rocko', 'Grandpa'], female: ['Tingting', 'Meijia', 'Kyoko', 'Yuna', 'Samantha', 'Shelley', 'Sandy', 'Flo'] }

// ponytail: other languages written in Latin letters are read with an English voice; take the language from the
// project when one of them is wanted.
function localeOf(text: string): string {
  if (/\p{Script=Hangul}/u.test(text)) return 'ko_KR'
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return 'ja_JP'
  return /\p{Script=Han}/u.test(text) ? 'zh_CN' : 'en_US'
}

const run = (args: string[], input = ''): Promise<string> =>
  new Promise((resolve, reject) => {
    const child = execFile('/usr/bin/say', args, { maxBuffer: 1 << 22 }, (error, stdout) => (error ? reject(error) : resolve(stdout)))
    child.stdin?.on('error', () => undefined)
    child.stdin?.end(input)
  })

// Installed voices: the name `say` takes, such as "Reed (中文（中国大陆）)", and the language.
let installed: Promise<{ name: string; locale: string }[]> | null = null
const listVoices = (): Promise<{ name: string; locale: string }[]> =>
  (installed ??= run(['-v', '?']).then((out) => [...out.matchAll(/^(.+?)\s+([a-z]{2,3}_[A-Z]{2})\s+#/gm)].map((m) => ({ name: m[1]!, locale: m[2]! }))))

// Who has which voice in the project, by speaker; '' is the narrator.
function readCast(file: string): Record<string, string> {
  try {
    return z.record(z.string(), z.string()).parse(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    // No line has been read out yet, or the file is damaged: voices are given out anew.
    return {}
  }
}

// The same speaker keeps the same voice in every scene of the project; a new one gets the voice fewest others have.
async function voiceFor(root: string | null, { text, speaker = '', voice }: SpokenLine): Promise<string> {
  const locale = localeOf(text)
  const wanted = voice ? VOICES[voice] : [...VOICES.male, ...VOICES.female]
  const has = (await listVoices()).filter((v) => v.locale === locale)
  const base = (v: { name: string }): string => v.name.split(' (')[0]!
  const fit = wanted.flatMap((w) => has.filter((v) => base(v) === w))
  const from = fit.length > 0 ? fit : has
  if (from.length === 0) throw new Error(`no voice for ${locale} on this computer`)
  const file = root && join(root, '.forelens', 'voices.json')
  const cast = file ? readCast(file) : {}
  const kept = from.find((v) => base(v) === cast[speaker])
  if (kept) return kept.name
  const others = (v: { name: string }): number => Object.entries(cast).filter(([who, name]) => who !== speaker && name === base(v)).length
  const given = from.reduce((best, v) => (others(v) < others(best) ? v : best))
  if (file) {
    mkdirSync(join(root, '.forelens'), { recursive: true })
    writeJsonAtomic(file, { ...cast, [speaker]: base(given) })
  }
  return given.name
}

const making = new Map<string, Promise<string>>()

// The WAV file of the line in `dir`, made once for the same words and voice. `root`: the project it belongs to.
export async function speak(dir: string, root: string | null, line: SpokenLine): Promise<string> {
  const name = await voiceFor(root, line)
  const file = join(dir, `${createHash('sha256').update(`${name}\n${line.text}`).digest('hex').slice(0, 32)}.wav`)
  if (existsSync(file)) return file
  const made =
    making.get(file) ??
    (async () => {
      mkdirSync(dir, { recursive: true })
      const part = `${file}.part.wav`
      try {
        await run(['-v', name, '-f', '-', '-o', part, '--data-format=LEI16@24000'], line.text)
        writeFileAtomic(file, trimmed(await readFile(part)))
      } finally {
        rmSync(part, { force: true })
        making.delete(file)
      }
      return file
    })()
  making.set(file, made)
  return made
}

// The sound inside a WAV file: samples a second, bytes a second, and where its data is; null for a file that is no WAV.
function wavData(b: Buffer): { rate: number; bytesPerSecond: number; start: number; size: number } | null {
  if (b.length < 12 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') return null
  let rate = 0
  let bytesPerSecond = 0
  for (let at = 12; at + 8 <= b.length; ) {
    const tag = b.toString('latin1', at, at + 4)
    const size = b.readUInt32LE(at + 4)
    if (tag === 'fmt ' && at + 20 <= b.length) {
      rate = b.readUInt32LE(at + 12)
      bytesPerSecond = b.readUInt32LE(at + 16)
    }
    if (tag === 'data') return bytesPerSecond > 0 ? { rate, bytesPerSecond, start: at + 8, size: Math.min(size, b.length - at - 8) } : null
    at += 8 + size + (size % 2)
  }
  return null
}

// How long a WAV file plays; null for a file that is no WAV.
export async function wavSeconds(path: string): Promise<number | null> {
  const found = wavData(await readFile(path))
  return found && found.size / found.bytesPerSecond
}

// `say` ends every line with half a second of silence, which would make the line look longer than it is said.
function trimmed(b: Buffer): Uint8Array {
  const found = wavData(b)
  if (!found) throw new Error('the computer\'s voice wrote no WAV file')
  const samples = Float32Array.from({ length: Math.floor(found.size / 2) }, (_, i) => b.readInt16LE(found.start + i * 2) / 32767)
  const last = samples.findLastIndex((x) => Math.abs(x) > 0.005)
  return encodeWav(samples.subarray(0, Math.min(samples.length, last + 1 + Math.round(found.rate * 0.05))), found.rate)
}
