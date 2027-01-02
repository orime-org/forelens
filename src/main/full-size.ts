import { basename, join } from 'node:path'
import { existsSync, statSync } from 'node:fs'
import { SAMPLE_DAYS } from '../shared/film-models.js'
import { MeasuredSchema, unevenIn } from '../shared/uneven.js'
import { loadRecords } from './chat-log.js'
import { heardIn, spread } from './clip-input.js'
import { lookAtFile } from './film-review.js'
import { fileSeconds } from './gateway.js'
import type { Judge } from './judging.js'
import { madeFiles } from './made-by.js'
import { planIn } from './plan.js'
import { weighed, write, type Studio } from './studio.js'

// A clip in its full size is the sample over again, and was paid for several times over: somebody who did not make it
// holds the two against each other, shot by shot, before the user has it as finished.

const FULL = [
  'The same clip: in every pair the same people, things and place, in the same position, at the same size, seen from the same side, at the same moment of what they do. Finer detail is what it was made for; somebody or something else, another face, hair, garment or colour, a thing more or fewer, or another moment is not.',
  'What only this size shows: faces, eyes, teeth, hands and fingers, and how they hold things, are whole and as bodies are; cloth, hair, edges and surfaces are as in the world, or as the film is drawn, without doubled lines, smears or patterns that crawl.',
  'Letters and signs: whatever can be read now and could not before is right, or is nothing anybody reads.',
  'The cuts: the same shots in the same order, cut at the same seconds, and nothing jumps or flashes in between.',
  'The sound: every line that is heard in the sample is heard here, by the same voice, at the same time, and nothing is added or broken off. It holds when nobody could listen.',
]
const FULL_JUDGE = `You judge the full size of a clip against its sample. The user has seen the sample and agreed to it; what you look at is the same clip made again larger, so whatever differs, but for finer detail, is a fault of it. You did not make it. Open every picture first, in order: each pair shows one moment, the sample first and the full size after it.

Say only what you see, with its second; when the pictures do not show it, say so and let it hold. What is wrong in the sample in the same way is known, and no fault here.`

const MOST = 14
// Where to look: the beginning and the middle of every shot, as far as its cuts can be measured.
async function momentsOf(root: string, studio: Studio, file: string, seconds: number): Promise<number[]> {
  const cuts = await studio.window({ kind: 'measureFrames', root, file }).then(
    (bytes) => unevenIn(MeasuredSchema.parse(JSON.parse(Buffer.from(bytes).toString()))).cuts,
    () => [],
  )
  const starts = [0, ...cuts]
  const shots = starts.flatMap((s, i) => [s + 0.1, (s + (starts[i + 1] ?? seconds)) / 2])
  const even = Array.from({ length: Math.ceil(seconds) }, (_, i) => i + 0.5)
  const near = (at: number): boolean => shots.some((x) => Math.abs(x - at) < 0.6)
  return spread(
    [...shots, ...even.filter((at) => !near(at))]
      .filter((at) => at < seconds - 0.05)
      .map((at) => Math.round(at * 100) / 100)
      .sort((a, b) => a - b),
    MOST,
  )
}

export async function lookAtFullSize(
  root: string,
  studio: Studio,
  judge: Judge,
  made: { title: string; sample: string; scenes: string[] },
  file: string,
  by: { key: string; agentId: string },
): Promise<string> {
  try {
    const pictures: string[] = []
    const moments = await momentsOf(root, studio, made.sample, Math.min(fileSeconds(root, made.sample), fileSeconds(root, file)))
    for (const at of moments) {
      const pair = []
      for (const [side, of] of [
        ['sample', made.sample],
        ['full', file],
      ] as const)
        pair.push(
          write(
            root,
            `renders/looked/${basename(file).replace(/\.\w+$/, '')}-${side}-${at.toFixed(2)}.jpg`,
            await studio.window({ kind: 'takeFrame', root, file: of, at }),
          ),
        )
      pictures.push(`${at.toFixed(2)} s: the sample ${pair[0]}, the full size ${pair[1]}`)
    }
    const heard = async (of: string): Promise<string> => (await heardIn(root, studio, of, by).catch(() => '(nobody could listen)')) ?? '(it has no sound)'
    const plan = planIn(loadRecords(root), made.scenes)
    const { open, left } = await lookAtFile(root, {
      subject: `full ${made.sample}`,
      title: made.title,
      file,
      mark: file,
      questions: FULL,
      instructions: FULL_JUDGE,
      plan,
      about: [
        `The sample is ${made.sample}, the full size ${file}.`,
        '',
        'The pairs:',
        ...pictures.map((p) => `- ${p}`),
        '',
        `Heard in the sample:\n${await heard(made.sample)}`,
        '',
        `Heard in the full size:\n${await heard(file)}`,
      ],
      judge,
    })
    const found = [open, left].filter(Boolean).join('\n')
    return `${studio.text(open ? 'gen.full.wrong' : 'gen.full.right')}${found ? `\n${weighed(found, studio.text)}` : ''}`
  } catch (error) {
    return studio.text('gen.looked.failed', { reason: error instanceof Error ? error.message : String(error) })
  }
}

// Until when the clips of the film can be brought to their full size, for whoever tells the user that they can be.
export function fullSizeUntil(root: string, files: string[]): string {
  const made = new Map(madeFiles(root).map((m) => [m.file, m]))
  // A scene put together from samples; what is made from one sample alone is its full size already.
  const samples = files
    .flatMap((f) => (made.get(f)?.sample ? [f] : made.get(f)?.joined ? (made.get(f)?.from ?? []).filter((x) => made.get(x)?.sample) : []))
    .filter((f) => existsSync(join(root, f)))
  if (samples.length === 0) return ''
  const first = Math.min(...samples.map((f) => statSync(join(root, f)).mtimeMs)) + SAMPLE_DAYS * 86_400_000
  return first < Date.now()
    ? 'Some of its samples are too old to be brought to their full size: those scenes can only be generated again, which gives other clips.'
    : `Its samples can be brought to their full size until ${new Date(first).toLocaleString('sv-SE').slice(0, 16)}, when the first of them is no longer kept.`
}
