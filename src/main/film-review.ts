import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { plannedShots } from '../shared/workspace/acting.js'
import { summaryOf, type Breakdown } from '../shared/workspace/breakdown.js'
import { ActingSchema, ScriptSchema, type Acting } from '../shared/workspace/records.js'
import { judgeOpen, KeptSchema, type Judge, type Judging, type Kept, type Question } from './judging.js'
import { PRINCIPLES } from './scene-review.js'

// The words of a film are only as good as what two people who cannot ask each other would make of them. What they leave
// open is made up by whoever comes next: whoever builds the white model, the picture model, the video model. So the plan
// is judged before anything is built from it, the words a model is given before they are paid for, and what comes back
// before anything is made from it. There is no list of mistakes: a shot is divided into everything that is seen and
// heard of it, and each part has to be settled.

const ASPECTS = {
  place: 'Place and space: where everyone and everything seen stands or lies, on which side, how far from what, and what is in front, behind and between',
  body: 'Bodies and movement: how each person stands, sits or holds themselves as it begins; every movement from its beginning to its end, with its side, its direction, its pace, which hand or foot and what it touches; what makes each thing move; how it all ends',
  face: 'Faces and feeling: what everyone seen or heard feels, how strongly, what shows it in eyes, brow, mouth, breath, hands and voice, and when it changes',
  looks: 'Looks: people, clothes, places and things as far as they are seen: shape, material, colour, state, number',
  light: 'Light, colour and style: where the light comes from, how bright and warm it is, what lies in the dark, whether it changes, and what kind of picture it is',
  camera: 'Camera: how close it is, from which side and height, what the frame cuts off, how it moves, from where to where and how fast, and how the shot joins the ones beside it',
  time: 'Time: what happens first, next and last, and how long each part takes in the seconds there are',
  sound: 'Sound: every word spoken, by whom and how; what the place sounds like; the sound of each thing that is seen to make one; the music and where it comes in, or that there is none',
} as const
type Aspect = keyof typeof ASPECTS
const OF_PICTURE: Aspect[] = ['place', 'body', 'face', 'looks', 'light', 'camera']
const OF_CLIP: Aspect[] = [...OF_PICTURE, 'time', 'sound']
const SEEN_IN_CLIP: Aspect[] = [...OF_PICTURE, 'time']
const HEARD = {
  source: 'What is heard: whose voice (age, timbre, how deep, how clear, where from) or which instruments and things, how close and in what room',
  feeling: 'Its feeling: which, how strong, what in the sound carries it, and where it changes',
  course: 'Its course: what comes first, next and last, how fast, how loud, how it begins and ends, every word as it is spoken, and what must not be heard',
} as const

export interface PlannedScene {
  title: string
  about: string
  place: string
  light: string
  music: string
  shots: { words: string; acting: Omit<Acting, 'shot'>[] }[]
  script: string
}
export interface Plan {
  style: string
  music: string
  scenes: PlannedScene[]
  // People, places and things that the scenes share, each with its description, and its picture once there is one, which
  // then settles what it looks like.
  shared: { name: string; words: string; picture?: string | undefined }[]
}

const lines = (blocks: { type: string; text: string }[]): string => blocks.map((b) => (b.type === 'dialogue' ? `  "${b.text}"` : b.text)).join('\n')

export function planOf(b: Breakdown): Plan {
  return {
    style: b.style ?? '',
    music: b.music ?? '',
    scenes: b.scenes.map((s) => {
      const { about, shots } = plannedShots(summaryOf(s))
      return { title: s.title, about, place: s.place, light: s.light ?? '', music: s.music ?? '', script: lines(s.script), shots: shots.map((words, i) => ({ words, acting: s.shots[i]?.acting ?? [] })) }
    }),
    shared: [...b.characters, ...b.places, ...b.props].map((x) => ({ name: x.name, words: x.description })),
  }
}

const RecordsSchema = z.object({
  project: z.object({ style: z.string().default(''), music: z.string().default('') }),
  scenes: z.array(z.object({ id: z.string(), title: z.string(), summary: z.string().default(''), acting: z.array(ActingSchema).default([]), light: z.string().default(''), music: z.string().default(''), set: z.object({ name: z.string() }).nullable().default(null) })),
  script: ScriptSchema,
})
// The plan as the project keeps it; `ids`: only these scenes.
export function planIn(records: unknown, ids?: string[]): Plan {
  const read = RecordsSchema.safeParse(records)
  if (!read.success) return { style: '', music: '', scenes: [], shared: [] }
  const { project, scenes, script } = read.data
  return {
    ...project,
    scenes: scenes
      .filter((s) => !ids || ids.includes(s.id))
      .map((s) => {
        const { about, shots } = plannedShots(s.summary)
        return { title: s.title, about, place: s.set?.name ?? '', light: s.light, music: s.music, script: lines(script.sections.find((x) => x.sceneId === s.id)?.blocks ?? []), shots: shots.map((words, i) => ({ words, acting: s.acting.flatMap(({ shot, ...a }) => (shot === i + 1 ? [a] : [])) })) }
      }),
    shared: [],
  }
}

const actingText = (acting: Omit<Acting, 'shot'>[]): string[] => acting.map((a) => `    ${a.name} does: ${a.does || '(nothing said)'} | feels: ${a.feels || '(nothing said)'}`)
export const shotText = (shot: PlannedScene['shots'][number]): string => [shot.words, ...actingText(shot.acting)].join('\n')
const sceneText = (s: PlannedScene): string =>
  [`Scene "${s.title}"${s.place ? `, at ${s.place}` : ''}`, s.about, s.light && `Light: ${s.light}`, s.music && `Music: ${s.music}`, ...s.shots.map((shot, i) => `- shot ${i + 1}: ${shotText(shot)}`), s.script && `Script:\n${s.script.replace(/^/gm, '  ')}`].filter(Boolean).join('\n')
const filmText = (p: Plan): string => [p.style && `Style of the film: ${p.style}`, p.music && `Music of the film: ${p.music}`].filter(Boolean).join('\n')

const hash = (...parts: string[]): string => createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 16)
const keptIn = (root: string, name: string): Pick<Judging, 'known' | 'keep'> => {
  const file = join(root, '.forelens', 'reviews', `${name}.json`)
  let known: Kept = { verdicts: {}, rounds: 0 }
  try {
    known = KeptSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    // never judged
  }
  return {
    known,
    keep: (kept) => {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, JSON.stringify(kept, null, 1))
    },
  }
}

const TEST = `The test is always the same. Two people who never speak to each other, and cannot ask, each make it from these words alone. Would what they make be the same in everything a viewer notices? What both would do alike without being told is settled. What each would have to make up is open, however fine the words sound. Work it out: picture two ways of doing it that both obey the words; when somebody watching the film once would tell them apart, because the space, what someone does or feels, or what it looks and sounds like is another, it is open.

What the words do not say is as such things ordinarily are, and both would take it so: a door falls shut, a bell on a door rings when it opens, shoes are heard on wood. How a thing works inside is nobody's question. Only where the ordinary way leaves two that look different, or where this film needs another, do the words have to say it.

It is open too when the words
- contradict each other, or something else you are given;
- ask for what cannot happen. Everything follows from these principles:
${PRINCIPLES}
- name an idea nobody can see or hear ("tense", "beautiful", "sad") without what shows it.

Not open: a difference nobody would notice while the film runs; how a thing is built or fixed on; a fraction of a second, unless something no longer fits in; which finger; exact metres, lens numbers and frames; how it is worded; whether you would have made the film another way. What the story, the style and the user's own choices are is not yours to judge. Where nothing of the kind is there (nobody is seen, nothing moves), it is settled.

Look for what is missing: nobody needs you to say that it is good. But every point you raise costs a round of work, so raise what a viewer would see, and say in mend what exactly is left open, the two ways it could go, and words that would settle it, in the language the plan is written in: the plainest way it would really happen, in one short sentence. They bring in no thing, part or movement that was not there, since each of those would have to be settled again.`

const PLAN_JUDGE = `You judge the plan of a film before anything is built from it. You did not write it. Someone will place people and cameras in 3D from these words, someone else will make the pictures, and a video model the clips; none of them can ask.

${TEST}

What is settled elsewhere in what you are given counts for every shot: the style of the film, the light of the scene, the shot before, the script.

Answer with the judge tool, a verdict for every number. When all are judged, end with one sentence.`

const WORDS_JUDGE = `You judge the words a model is about to be given to make a picture, a clip or a sound of a film. You did not write them. The model cannot ask: it makes exactly what the words and files say and makes up the rest, and each try is paid for.

${TEST}

A file the words name settles what they say to take from it: a white-model video the camera, the cuts, where people stand, their paths, turns and timing; a picture what someone or something looks like; a voice its timbre. Open the pictures before you judge. The words have to say who is who in it, and must not tell another story than the file. What the plan says and the words leave out is open: the model never sees the plan.

Answer with the judge tool, a verdict for every number; give in "words" the pieces of the prompt that settle it, copied exactly (the {{ref:…}} mark for what a file settles). When all are judged, end with one sentence.`

const LOOK_JUDGE = `You judge a picture or clip that a model made for a film. You did not make it, and the one who did wants to go on. Open every picture you are given first, and look for what is wrong in it before you look for what is right.

For every question hold what is really seen against what was asked: the prompt, the plan, the white model, the pictures of people and places. Red lines in a picture are the outlines of the white model at that moment: hands, cloth and faces may leave them; a table edge, a person's place, size and side may not. And whatever was asked, it has to be possible. Everything follows from these principles:
${PRINCIPLES}
Follow each person and each thing from picture to picture: what has moved, and what moved it? What is suddenly somewhere else, another size, doubled or gone? Which hand, how many fingers, which way does the head sit on the neck?

Say only what you see, with the second it is seen at; when the pictures do not show it, say so and let it hold. A difference nobody watching would notice is no fault.

Answer with the judge tool, a verdict for every number: in found what is seen, and for what does not hold in mend what is wrong, at which second, and what it comes from: the white model, a picture it was made from, the words of the prompt, or the plan, in the language the plan is written in. When all are judged, end with one sentence.`

type Left = { text: string; mend?: string | undefined }
const told = (points: Left[]): string => points.map((p) => `- ${p.text.split('\n')[0]!.slice(0, 160)}\n    ${p.mend}`).join('\n')

function planQuestions(plan: Plan, s: PlannedScene): Question[] {
  const film = hash(filmText(plan), s.light, s.music, s.place)
  return [
    ...s.shots.flatMap((shot, i) => OF_CLIP.map((a) => ({ key: hash(a, film, shotText(shot)), text: `Shot ${i + 1}. ${ASPECTS[a]}.` }))),
    { key: hash(film, sceneText(s)), text: 'The scene as a whole: every line and every event of the script is told by a shot; from each shot to the next, people, things, hands, light and sides go on from where they were; nothing said in one place is said otherwise in another; and it all fits in its seconds.' },
  ]
}

// Judges the scenes of a plan, each by somebody new, and what the scenes share. `open`: what has to be settled before
// anything is built from it; `left`: what is still open after three rounds.
export async function reviewPlan(root: string, plan: Plan, judge: Judge, meant: string[] = [], signal?: AbortSignal): Promise<{ open: string; left: string }> {
  const said = meant.length > 0 ? `\nLeft open on purpose, with the reason; judge whether it holds:\n${meant.map((m) => `- ${m}`).join('\n')}` : ''
  const shared = plan.shared.map((x) => `- ${x.name}: ${x.words || '(nothing said)'}${x.picture ? ` Its looks are settled by the picture ${x.picture}.` : ''}`).join('\n')
  const unseen = plan.shared.filter((x) => !x.picture)
  const work = [
    ...(unseen.length > 0
      ? [{ title: '', name: 'plan-shared', questions: unseen.map((x) => ({ key: hash(filmText(plan), x.name, x.words), text: `${x.name}: ${x.words || '(nothing said)'}\n    Would two makers draw the same one: shape, age, build, face, hair, clothes, material, colour, wear, size, and the one thing they are known by? For a place also what stands where, its doors and windows, and its light.` })), about: `What the scenes of the film share, and what every picture and clip is made from:\n${shared}` }]
      : []),
    ...plan.scenes.filter((s) => s.shots.length > 0).map((s) => ({ title: s.title, name: `plan-${hash(s.title)}`, questions: planQuestions(plan, s), about: `${sceneText(s)}${shared ? `\n\nWho and what is in the film:\n${shared}` : ''}` })),
  ]
  const results: { title: string; open: Left[]; left: Left[] }[] = []
  // ponytail: three at a time; more of them slow the user's computer down before they save time.
  const queue = [...work]
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let w = queue.shift(); w; w = queue.shift()) {
        const { title, name, questions, about } = w
        const { open, left } = await judgeOpen({ ...keptIn(root, name), questions, instructions: PLAN_JUDGE, message: (asked) => [filmText(plan), '', about, said, '', `Judge ${asked.length === questions.length ? 'all of these' : 'these, which are new, different or were open before'}:`, ...asked.map((q) => `${q.n}. ${q.text}`)].join('\n'), judge, signal, capped: true })
        results.push({ title, open, left })
      }
    }),
  )
  const say = (which: 'open' | 'left'): string => results.filter((r) => r[which].length > 0).map((r) => `${r.title ? `Scene "${r.title}"` : 'People, places and things'}:\n${told(r[which])}`).join('\n')
  return { open: say('open'), left: say('left') }
}

export interface Words {
  title: string
  modality: string
  input: Record<string, unknown>
  // What the model is given besides the words, a line for each file, and pictures of what they hold for the judge.
  files: string[]
  pictures: string[]
  // The scenes it is made for; `whole`: it is all of the one scene, so every planned shot of it counts.
  plan: Plan
  whole: boolean
  causes: string[]
}

// Judges the words of a generation. A thing made again under the same name goes on from what was settled before.
export async function reviewWords(root: string, w: Words, judge: Judge, signal?: AbortSignal): Promise<{ open: string; left: string }> {
  const text = Object.entries(w.input).filter(([, v]) => typeof v === 'string').map(([k, v]) => (k === 'prompt' || k === 'text' ? v : `${k}: ${String(v)}`)).join('\n')
  const shots = w.whole ? w.plan.scenes.flatMap((s) => s.shots) : []
  const parts: Question[] =
    w.modality === 'audio'
      ? Object.entries(HEARD).map(([id, about]) => ({ key: hash(w.title, id), text: `${about}.` }))
      : shots.length > 0
        ? shots.flatMap((shot, i) => OF_CLIP.map((a) => ({ key: hash(a, shotText(shot)), text: `Shot ${i + 1}. ${ASPECTS[a]}.` })))
        : (w.modality === 'video' ? OF_CLIP : OF_PICTURE).map((a) => ({ key: hash(w.title, a), text: `${ASPECTS[a]}.` }))
  const questions = [...parts, { key: hash(text, ...w.files), text: 'All of it together: the words agree with themselves, with every file they are given and with the plan, every file is told what it is for, and everything they ask for can happen.' }]
  const { open, left } = await judgeOpen({
    ...keptIn(root, `words-${hash(w.modality, w.title, ...w.plan.scenes.map((s) => s.title))}`),
    questions,
    words: text,
    instructions: WORDS_JUDGE,
    message: (asked) =>
      [
        `It is for: ${w.title} (${w.modality}).`,
        ...Object.entries(w.input).filter(([, v]) => typeof v === 'number' || typeof v === 'boolean').map(([k, v]) => `${k}: ${String(v)}`),
        ...(w.files.length > 0 ? ['', 'The files it is given:', ...w.files.map((f) => `- ${f}`)] : []),
        ...(w.pictures.length > 0 ? ['', `Open these first: ${w.pictures.join(', ')}.`] : []),
        '',
        'THE WORDS, from here',
        text,
        'to here.',
        '',
        `What the film's plan says, which the model does not see:`,
        filmText(w.plan),
        ...w.plan.scenes.map(sceneText),
        ...(w.causes.length > 0 ? ['', 'What happens in the white model, and what causes it:', ...w.causes.map((c) => `- ${c}`)] : []),
        '',
        `Judge ${asked.length === questions.length ? 'all of these' : 'these; the others are settled'}:`,
        ...asked.map((q) => `${q.n}. ${q.text}`),
      ].join('\n'),
    judge,
    signal,
    capped: true,
  })
  return { open: told(open), left: told(left) }
}

export interface Look {
  title: string
  prompt: string
  // What there is to look at, a line for each picture or sheet, saying what it shows.
  pictures: string[]
  given: string[]
  plan: Plan
  // The shots of the clip, each with its seconds; none for a picture.
  shots: string[]
  causes: string[]
}

// Has somebody who did not make it look at a picture or clip; what is wrong with it, empty when nothing is.
export async function lookAt(l: Look, judge: Judge): Promise<string> {
  const questions: Question[] =
    l.shots.length > 0
      ? l.shots.flatMap((shot, i) => SEEN_IN_CLIP.map((a) => ({ key: `${i}-${a}`, text: `${shot} ${ASPECTS[a]}.` })))
      : OF_PICTURE.map((a) => ({ key: a, text: `${ASPECTS[a]}.` }))
  const { open } = await judgeOpen({
    questions,
    known: { verdicts: {}, rounds: 0 },
    keep: () => undefined,
    instructions: LOOK_JUDGE,
    message: () =>
      [
        `It is: ${l.title}.`,
        '',
        'What to look at:',
        ...l.pictures.map((p) => `- ${p}`),
        ...(l.given.length > 0 ? ['', 'What it was made from, to hold it against:', ...l.given.map((g) => `- ${g}`)] : []),
        '',
        'THE WORDS it was made from, from here',
        l.prompt,
        'to here.',
        '',
        filmText(l.plan),
        ...l.plan.scenes.map(sceneText),
        ...(l.causes.length > 0 ? ['', 'What happens in the white model, and what causes it; look whether each happens here at that moment, and whether its cause is there:', ...l.causes.map((c) => `- ${c}`)] : []),
        '',
        'Judge all of these:',
        ...questions.map((q, i) => `${i + 1}. ${q.text}`),
      ].join('\n'),
    judge,
    capped: false,
  })
  return told(open)
}

