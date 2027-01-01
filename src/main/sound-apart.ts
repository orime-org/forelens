import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SoundApart } from '../shared/edit-plan.js'
import { hear, submitTask, waitForTask } from './gateway.js'

// The sound of a finished clip taken apart, for an editing program: what is said, and everything else. Kept by what is
// heard in it, so that a second export neither waits nor pays again.
const FOLDER = '.forelens/apart'
// One model takes the voice out cleanly and leaves the rest as it was. The other one finds the music, and takes rain and
// clocks for it too: what it found is listened to by itself. Asked about the whole clip, the listening model misses music
// that lies under rain or a voice.
const VOICES = 'vocal-remover'
const STEMS = 'seed-audio-1.5-stem-separation'

const MUSIC =
  'This is one layer taken out of a longer recording by a program that looks for music, and it often takes other sounds for it. Is this layer music: a melody, chords, a held note or a pulse played by instruments or sung? Rain, water, wind, clocks, ticking, humming machines, steps and voices that speak are no music, nor is near silence. First say in a few words what you hear. Then, on a line of its own, write MUSIC: yes or MUSIC: no.'

const under = new Map<string, Promise<string[]>>()

export async function soundApart(
  root: string,
  key: string | null,
  wav: Uint8Array,
  spoken: boolean,
  text: (key: string, values?: Record<string, string | number>) => string,
): Promise<SoundApart | null> {
  if (!key) return null
  const name = createHash('sha256').update(wav).digest('hex').slice(0, 16)
  const source = `${FOLDER}/${name}.wav`
  mkdirSync(join(root, FOLDER), { recursive: true })
  const made = (model: string): Promise<string[]> => {
    const note = join(root, FOLDER, `${name}-${model}.json`)
    if (existsSync(note)) {
      const kept = JSON.parse(readFileSync(note, 'utf8')) as string[]
      if (kept.every((f) => existsSync(join(root, f)))) return Promise.resolve(kept)
    }
    const running = under.get(note)
    if (running) return running
    const work = (async () => {
      writeFileSync(join(root, source), wav)
      const title = text('filmExport.soundApart')
      const id = await submitTask(root, key, model, { audio: source }, text)
      const { files } = await waitForTask(root, key, { id, title, agentId: 'director', model }, text, FOLDER)
      writeFileSync(note, JSON.stringify(files))
      return files
    })().finally(() => under.delete(note))
    under.set(note, work)
    return work
  }
  const [voices, stems] = await Promise.all([spoken ? made(VOICES) : null, made(STEMS)])
  if ((voices && voices.length < 2) || stems.length < 3) throw new Error('the sound did not come back in parts')
  const found = { bytes: readFileSync(join(root, stems[2]!)), format: stems[2]!.endsWith('.wav') ? ('wav' as const) : ('mp3' as const) }
  const heard = await hear(root, key, found, { agentId: 'director', title: text('filmExport.soundApart') }, MUSIC)
  const music = /MUSIC:\W*yes/i.test(heard)
  return { voice: voices?.[0] ?? null, rest: voices?.[1] ?? null, effects: music ? stems[1]! : null, music: music ? stems[2]! : null }
}
