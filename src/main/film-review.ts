import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { filmText, sceneText, shotText, type Plan, type PlannedScene } from './plan.js'
import { heardSince, spokenSince } from './made-by.js'
import { NOTED, wantedOfFilm } from './pointed-out.js'
import { DIRECTOR, heldBackBy, once, THINGS, ReviewRecordSchema, ROUNDS, STAGES, type Proposal, type ReviewRecord, type Stage } from '../shared/review.js'
import { judgeOpen, KeptSchema, told, unjudged, type Judge, type Judging, type Kept, type Question } from './judging.js'
import { wayOf } from './own-look.js'
import { loadRecords } from './chat-log.js'
import { readLibrary } from '../shared/workspace/pictures.js'
import { asksOf, foundBy, ownerJudge, proposes, thingsWay, type Owned } from './owners.js'
import {
  asOnPicture,
  BETWEEN,
  BY_EAR,
  CARRIED,
  CARRY_JUDGE,
  DRAWN,
  DRAWN_JUDGE,
  BODY_IN_CLIP,
  BODY_IN_WORDS,
  COUNT_IN_CLIP,
  COUNT_IN_WORDS,
  LISTED,
  HELD,
  LOOK_JUDGE,
  LOOK_PLAN_JUDGE,
  PLACE_THROUGH,
  SCRIPT_JUDGE,
  TEST,
  THING_THROUGH,
  THINGS_IN_CLIP,
  WEATHER_IN_CLIP,
  EMPTY_IN_CLIP,
  LETTERS_IN_CLIP,
  CAMERA_IN_PLAN,
  CUTS_IN_PLAN,
  CUTS_IN_FILM,
  WORDS_FIRST,
  WORDS_JUDGE,
} from './review-questions.js'

// The words of a film are only as good as what two people who cannot ask each other would make of them. What they leave
// open is made up by whoever comes next: whoever builds the white model, the picture model, the video model. So the
// script is judged first, then the look, then the shots, all before anything is built from them; the words a model is
// given before they are paid for; what comes back before anything is made from it; and the film when it is together.
// There is no list of mistakes: a shot is divided into everything that is seen and heard of it, and each part has to be
// settled.

const ASPECTS = {
  place: 'Place and space: where everyone and everything seen stands or lies, on which side, how far from what, and what is in front, behind and between',
  body: 'Bodies and movement: how each person stands or sits as it begins; every movement from its beginning to its end, with its side, its direction, its pace, which hand or foot and what it touches; what makes each thing move; how it all ends',
  face: 'Faces and feeling: what everyone seen or heard feels, how strongly, one sign that shows it and can be seen or heard from this camera, and when it changes. Where the shot is near enough to read a face and the feeling turns in it, or is not what the words or the smile say, what brow, eyes and mouth change from and to, and after what. How the rest of the face and body plays it is left open on purpose',
  looks: 'Looks: people, clothes, places and things as far as they are seen: shape, material, colour, state, number',
  light:
    'Light, colour and style: where the light comes from, how bright and warm it is, what lies in the dark, whether it changes, and what kind of picture it is',
  camera:
    'Camera: how close it is, from which side and height, what the frame cuts off, how it moves, from where to where and how fast, and how the shot joins the ones beside it',
  time: 'Time: what happens first, next and last, and how long each part takes in the seconds there are',
  sound:
    'Sound: every word spoken, by whom and how; what the place sounds like; the sound of each thing that is seen to make one; the music and where it comes in, or that there is none',
} as const
type Aspect = keyof typeof ASPECTS
const OF_PICTURE: Aspect[] = ['place', 'body', 'face', 'looks', 'light', 'camera']
const OF_CLIP: Aspect[] = [...OF_PICTURE, 'time', 'sound']
const HEARD = {
  source: 'What is heard: whose voice (age, timbre, how deep, how clear, where from) or which instruments and things, how close and in what room',
  feeling: 'Its feeling: which, how strong, what in the sound carries it, and where it changes',
  course: 'Its course: what comes first, next and last, how fast, how loud, how it begins and ends, every word as it is spoken, and what must not be heard',
} as const

export const hash = (...parts: string[]): string => createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 16)
export const folder = (root: string): string => join(root, '.forelens', 'reviews')
export const keptIn = (root: string, name: string, stage: Stage, title: string, by?: string): Pick<Judging, 'known' | 'keep'> => {
  const file = join(folder(root), `${name}.json`)
  let known: Kept = unjudged(stage, title)
  try {
    known = { ...KeptSchema.parse(JSON.parse(readFileSync(file, 'utf8'))), stage, title }
  } catch {
    // never judged
  }
  return {
    known,
    keep: (kept) => {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, JSON.stringify({ ...kept, ...(by ? { by } : {}) }, null, 1))
    },
  }
}

// How every review of the film stands, in the order of the stages, for the user to read.
export function reviewsOf(root: string): ReviewRecord[] {
  if (!existsSync(folder(root))) return []
  // The words of a picture are left out: the picture itself is there to be looked at.
  const all = readdirSync(folder(root)).flatMap((name) => {
    if (name.startsWith('still-')) return []
    try {
      const read = ReviewRecordSchema.safeParse(JSON.parse(readFileSync(join(folder(root), name), 'utf8')))
      return read.success && read.data.history.length > 0 ? [read.data] : []
    } catch {
      return [] // being written
    }
  })
  return all.sort((a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage) || a.history[0]!.at.localeCompare(b.history[0]!.at))
}

const PLAN_JUDGE = `You judge the plan of a film before anything is built from it. You did not write it. Someone will place people and cameras in 3D from these words, someone else will make the pictures, and a video model the clips; none of them can ask.

${WORDS_FIRST}

${TEST}

What is settled elsewhere in what you are given counts for every shot: the style of the film, the light of the scene, the shot before, the script.`

const FILM_JUDGE = `You judge a finished film as its first viewer: every scene of it is made, one after the other. You took no part in it. Look at what shows when its scenes stand together, and at whether each still stands where the film was planned. Open every picture first, in order.

Some pictures have a frame of the white model at the left and the same moment of the clip at the right, with the outlines of the white model on it in red. The white model is the scene as it was built and judged, and the scenes that play in one place are built in the same one: it settles where everybody and everything is. Say for each of these pictures, first from the left half alone and then from the right half alone, who is at which side, end or corner of what, in front of or behind what, and facing where; then hold the two against each other, and against the other scenes in that place. Light, faces and how finely a thing is made are not the white model's to say. Somebody who sits, stands or goes on another side of a thing than there is severe.

What is heard was written down for you by somebody who listened to each scene and was not told what it should be. A word written with another character that sounds the same is the same word.${BY_EAR}

The film is the files of its scenes named below, and nothing else: that is what the user plays and takes out. What was mended in another file, such as a version of the whole film put together beside them, is not in the film; judge the scenes as they are, and call it major when a mend stands only there.

Say only what you see or read there, with the scene and the second. For what does not hold, say in mend in which scene it is mended and what it comes from: the script, a picture or voice it was made from, the white model, or how the clips are joined.`

function planQuestions(plan: Plan, s: PlannedScene): Question[] {
  const film = hash(filmText(plan), s.light, s.music, s.place)
  return [
    ...s.shots.flatMap((shot, i) => OF_CLIP.map((a) => ({ key: hash(a, film, shotText(shot)), text: `Shot ${i + 1}. ${ASPECTS[a]}.` }))),
    {
      key: hash(film, sceneText(s)),
      text: 'The scene as a whole: every line and every event of the script is told by a shot; from each shot to the next, people, things, hands, light and sides go on from where they were; nothing said in one place is said otherwise in another; nobody feels or gets ready for what they cannot know yet; where there would be other people, in a street, a class, a restaurant, it is said whether there are any, about how many, and what those near do; and it all fits in its seconds.',
    },
    { key: hash('camera says', film, sceneText(s)), text: CAMERA_IN_PLAN },
    ...(s.shots.length > 1 ? [{ key: hash('cuts', film, sceneText(s)), text: CUTS_IN_PLAN }] : []),
  ]
}

const everyScene = (scenes: PlannedScene[]): string => scenes.map(sceneText).join('\n\n')

export const saidOn = (meant: string[]): string =>
  meant.length > 0 ? `\nMeant so, or the user's own, with the reason; judge whether it holds:\n${meant.map((m) => `- ${m}`).join('\n')}` : ''
export const judged = (asked: (Question & { n: number })[], of: Question[]): string =>
  [
    `Judge ${asked.length === of.length ? 'all of these' : 'these, which are new, different or were open before'}:`,
    ...asked.map((q) => `${q.n}. ${q.text}`),
  ].join('\n')
// `open`: what has to be settled before the next stage; `left`: small things that go on as they are, or what the user let go.
export interface Found {
  open: string
  left: string
}

// Judges the script by itself: whether the story works, before anybody plans how it looks.
export async function reviewScript(root: string, plan: Plan, judge: Judge, meant: string[] = [], signal?: AbortSignal): Promise<Found> {
  const scenes = plan.scenes.filter((s) => s.script)
  if (scenes.length === 0) return { open: '', left: '' }
  const whole = scenes.map((s) => s.script)
  const place = (about: string): string => [about, ...scenes.map((s) => s.title)].join('\n')
  const questions = [
    ...scenes.flatMap((s) => [
      {
        key: hash('purpose', s.script),
        text: `Scene "${s.title}": it is needed. Something is different at its end from its beginning (what somebody knows, wants, feels or has), and without it the film would lack that.`,
      },
      {
        key: hash('people', s.script),
        text: `Scene "${s.title}": everyone in it wants something and feels something, which can be told from what they do and say, and what changes it is there to see or hear.`,
      },
      {
        key: hash('lines', s.script),
        text: `Scene "${s.title}": every line is what this person, of this age, trade and mood, would say to this other one now, and can be said out loud; it does not explain to the viewer what both of them know.`,
      },
    ]),
    {
      key: hash('story', ...whole),
      place: place('story'),
      text: 'The story from its first scene to its last: each thing that happens follows from something before it; nobody knows, has or is somewhere without a way to it; a try that fails changes what is tried next; what is set up is used and what is used was set up; and somebody who has read nothing about it understands who these people are, what is at stake and how it ends.',
    },
    ...(scenes.length > 1 ? [{ key: hash('between', ...whole), place: place('between'), text: BETWEEN }] : []),
    {
      key: hash('length', ...whole),
      place: place('length'),
      text: 'Its length: what is done and said fits in the time the film or scene is meant to have, as far as one is named, with neither a rush nor an empty stretch.',
    },
    ...(plan.original
      ? [
          {
            key: hash('original', plan.original, ...whole),
            text: 'What it is made from: the people, their relations and the events taken over from the original are as they are there, and what differs is meant.',
          },
        ]
      : []),
  ]
  const { open, left, note } = await judgeOpen({
    ...keptIn(root, 'script', 'script', ''),
    questions,
    instructions: SCRIPT_JUDGE,
    message: (asked) =>
      [
        ...(plan.original ? [`The original it is made from: ${plan.original}. Open it first.`, ''] : []),
        'THE SCRIPT, from here',
        ...scenes.map((s) => `Scene "${s.title}"\n${s.script}\n`),
        'to here.',
        ...(plan.shared.length > 0 ? ['', 'Who and what is in it:', ...plan.shared.map((x) => `- ${x.name}: ${x.words}`)] : []),
        saidOn(meant),
        '',
        judged(asked, questions),
      ].join('\n'),
    judge,
    signal,
  })
  return { open: told(open, note), left: told(left) }
}

// Judges the look and sound of the film, before there are shots to be made in them.
export async function reviewLook(root: string, plan: Plan, judge: Judge, meant: string[] = [], signal?: AbortSignal): Promise<Found> {
  const scenes = plan.scenes.map(
    (s) => `- "${s.title}"${s.place ? `, at ${s.place}` : ''}. Light: ${s.light || '(nothing said)'} Music: ${s.music || '(nothing said)'}`,
  )
  if (!plan.style && !plan.music && !plan.scenes.some((s) => s.light || s.music || s.shots.length > 0)) return { open: '', left: '' }
  const all = hash(filmText(plan), ...scenes)
  const place = (about: string): string => [about, ...plan.scenes.map((s) => s.title)].join('\n')
  const questions = [
    {
      key: hash('picture', plan.style),
      text: 'What kind of picture it is: medium, the time it looks to be from, materials and surfaces, line or grain, how real people look. Two studios would make pictures that could stand in one film. It names no place, room, window, lamp, person or thing of the film: these words go into every picture, and whatever they name is painted behind a person who is to stand on empty ground. Those belong to the descriptions of the places and to the light of the scenes.',
    },
    {
      key: hash('colour', plan.style),
      text: 'Colour and light of the film: which colours lead and which are kept out, how bright, how hard, how warm, and what that is like in the dark parts.',
    },
    {
      key: hash('sound', plan.music),
      text: 'Music and sound: which instruments, mood and pace, where in the film music comes in, where it ends, and where there is none.',
    },
    {
      key: hash('scenes', all),
      place: place('scenes'),
      text: 'The scenes with each other: the light and music of every one are said, agree with its place and hour, with the scene before and after it, and with the look of the whole film.',
    },
    {
      key: hash('story', all, ...plan.scenes.map((s) => s.script)),
      place: place('story'),
      text: 'With the story: nothing in the look, light or music tells the viewer something else than the script does in that scene.',
    },
  ]
  const own = asksOf({ name: THINGS, of: 'look' }).map((text) => ({ key: hash('own', text, all), place: place(text), text }))
  const look = (by?: string): ReturnType<typeof judgeOpen> => {
    const asks = by ? own : questions
    return judgeOpen({
      ...keptIn(root, by ? 'look-own' : 'look', 'look', '', by),
      questions: asks,
      own: by ? { proposes: false } : undefined,
      instructions: by ? `${ownerJudge(by)}\n\n${WORDS_FIRST}` : LOOK_PLAN_JUDGE,
      message: (asked) =>
        [
          filmText(plan) || 'Nothing is said about the look or the music of the film.',
          '',
          'The scenes:',
          ...scenes,
          '',
          'The script:',
          ...plan.scenes.map((s) => `Scene "${s.title}"\n${s.script || s.about}`),
          saidOn(meant),
          '',
          judged(asked, asks),
        ].join('\n'),
      judge,
      signal,
    })
  }
  const [found, things] = await Promise.all([look(), look(THINGS)])
  const say = (here: string, theirs: string): string => [here, theirs && `${foundBy(THINGS)}:\n${theirs}`].filter(Boolean).join('\n')
  return { open: say(told(found.open, found.note), told(things.open)), left: say(told(found.left), told(things.left)) }
}

// Judges the shots of a plan, scene by scene, each by somebody new, and what the scenes share; `part`: these are only
// some scenes of the film.
export async function reviewPlan(root: string, plan: Plan, judge: Judge, meant: string[] = [], signal?: AbortSignal, part = false): Promise<Found> {
  const shared = plan.shared
    .map((x) => `- ${x.name}: ${x.words || '(nothing said)'}${x.picture ? ` Its looks are settled by the picture ${x.picture}.` : ''}`)
    .join('\n')
  const unseen = plan.shared.filter((x) => !x.picture)
  const planned = plan.scenes.filter((s) => s.shots.length > 0)
  const playedIn = (s: PlannedScene, name: string): boolean => s.shots.some((x) => x.acting.some((a) => a.name === name))
  const cast = plan.shared.filter((x) => planned.some((s) => playedIn(s, x.name)))
  const things = plan.shared.filter((x) => !cast.includes(x))
  const work: { title: string; said: string; name: string; stage: Stage; by?: string; questions: Question[]; about: string }[] = [
    ...(planned.length > 1 && !part
      ? [
          {
            title: '',
            said: 'From scene to scene',
            name: 'plan-between',
            stage: 'shots' as const,
            questions: [{ key: hash('between', everyScene(planned), shared), place: planned.map((s) => s.title).join('\n'), text: BETWEEN }],
            about: `${everyScene(planned)}${shared ? `\n\nWho and what is in the film:\n${shared}` : ''}`,
          },
        ]
      : []),
    ...(unseen.length > 0
      ? [
          {
            title: '',
            said: 'People, places and things',
            name: 'plan-shared',
            stage: 'cast' as const,
            questions: unseen.map((x) => ({
              key: hash(filmText(plan), x.name, x.words),
              place: x.name,
              text: `${x.name}: ${x.words || '(nothing said)'}\n    Would two makers draw the same one: shape, age, build, face, hair, clothes, material, colour, wear, size, and the one thing they are known by? For a place also what stands where, its doors and windows, and its light.`,
            })),
            about: `What the scenes of the film share, and what every picture and clip is made from:\n${shared}`,
          },
        ]
      : []),
    ...(part || planned.length === 0 || things.length === 0
      ? []
      : [
          {
            title: things.map((x) => x.name).join(' · '),
            said: 'Things and places, each followed through the film',
            name: 'plan-things',
            stage: 'shots' as const,
            questions: things.map((x) => {
              const named = planned.filter((s) => sceneText(s).includes(x.name))
              // Named nowhere, it may be there under another word, in any scene.
              const told = named.length > 0 ? named : planned
              return {
                key: hash('through', x.name, x.words, everyScene(told)),
                // Asked once, and again when it comes into another scene, as what is between the scenes is.
                place: [x.name, ...told.map((s) => s.title)].join('\n'),
                text: `${x.name}: ${planned.some((s) => s.place === x.name) ? PLACE_THROUGH : THING_THROUGH}`,
              }
            }),
            about: `${everyScene(planned)}\n\nWho and what is in the film:\n${shared}`,
          },
        ]),
    ...(part
      ? []
      : [...new Set(planned.flatMap((s) => (s.things ? [s.place] : [])))].map((place) => {
          const there = planned.filter((s) => s.place === place)
          return {
            title: place,
            said: `What there is in ${place}`,
            name: `plan-list-${hash(place)}`,
            stage: 'shots' as const,
            questions: [{ key: hash('listed', everyScene(there)), place: [place, ...there.map((s) => s.title)].join('\n'), text: LISTED(place) }],
            about: `${everyScene(there)}${shared ? `\n\nWho and what is in the film:\n${shared}` : ''}`,
          }
        })),
    ...(part || !planned.some((x) => x.place || x.things)
      ? []
      : [
          {
            title: '',
            said: foundBy(THINGS),
            name: `plan-own-${hash(THINGS)}`,
            stage: 'shots' as const,
            by: THINGS,
            questions: asksOf({ name: THINGS, of: 'way' }).map((text) => ({
              key: hash('own', text, everyScene(planned), shared),
              place: [text, ...planned.map((s) => s.title)].join('\n'),
              text,
            })),
            about: `${thingsWay(plan)}\n\nThe scenes:\n${everyScene(planned)}${shared ? `\n\nWho and what is in the film:\n${shared}` : ''}`,
          },
        ]),
    ...(part ? [] : cast).map(({ name, words }) => {
      const way = wayOf(plan, name)
      return {
        title: name,
        said: `${name}, read by the one who plays them`,
        name: `plan-own-${hash(name)}`,
        stage: 'shots' as const,
        by: name,
        questions: asksOf({ name, of: 'way' }).map((text) => ({ key: hash('own', text, words, way), text })),
        about: `You play ${name}: ${words}\n\nYour way through the film:\n${way}\n\nThe scenes you are in:\n${everyScene(planned.filter((s) => playedIn(s, name)))}`,
      }
    }),
    ...planned.map((s) => ({
      title: s.title,
      said: `Scene "${s.title}"`,
      name: `plan-${hash(s.title)}`,
      stage: 'shots' as const,
      questions: planQuestions(plan, s),
      about: `${sceneText(s)}${shared ? `\n\nWho and what is in the film:\n${shared}` : ''}`,
    })),
  ]
  const results: { said: string; open: string; left: string }[] = []
  // ponytail: three at a time; more of them slow the user's computer down before they save time.
  const queue = [...work]
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let w = queue.shift(); w; w = queue.shift()) {
        const { title, said, name, stage, by, questions, about } = w
        const { open, left, note } = await judgeOpen({
          ...keptIn(root, name, stage, title, by),
          questions,
          own: by ? { proposes: proposes(by) } : undefined,
          instructions: by ? `${ownerJudge(by)}\n\n${WORDS_FIRST}` : PLAN_JUDGE,
          message: (asked) => [filmText(plan), '', about, saidOn(meant), '', judged(asked, questions)].join('\n'),
          judge,
          signal,
        })
        results.push({ said, open: told(open, note), left: told(left) })
      }
    }),
  )
  const say = (which: 'open' | 'left'): string =>
    results
      .filter((r) => r[which])
      .map((r) => `${r.said}:\n${r[which]}`)
      .join('\n')
  return { open: say('open'), left: say('left') }
}

export interface Words {
  title: string
  // A picture or a sound: only what does not belong in it is looked for, since it is there soon and looked at then.
  still?: boolean | undefined
  // The scene has no clip yet. The user wants to see the whole film in its samples first, so its words hold it back no
  // longer than three rounds; what is still wrong is told with the sample.
  first?: boolean | undefined
  // What the user knows it as, where the title is an id.
  called?: string | undefined
  input: Record<string, unknown>
  // What the model is given besides the words, a line for each file, and pictures of what they hold for the judge.
  files: string[]
  pictures: string[]
  // Whether the film's list of things is given with the white model.
  counted?: boolean | undefined
  // The scenes it is made for; `whole`: it is all of the one scene, so every planned shot of it counts.
  plan: Plan
  whole: boolean
  causes: string[]
  // What the register says of what is seen in it.
  register?: string | undefined
  // How long the words are, and may be.
  room?: { is: number; most: number } | undefined
}

export const wordsIn = (input: Record<string, unknown>): string =>
  Object.entries(input)
    .filter(([, v]) => typeof v === 'string')
    .map(([k, v]) => (k === 'prompt' || k === 'text' ? v : `${k}: ${String(v)}`))
    .join('\n')
// What somebody who judges the words of something is given to read.
export const wordsText = (w: Words, asked: (Question & { n: number })[], of: Question[]): string =>
  [
    `It is for: ${w.title}${w.still ? '' : ', a clip'}.`,
    ...(w.room ? [`Its words are ${w.room.is} long, of at most ${w.room.most}, counted in Chinese characters or half an English word each.`] : []),
    ...Object.entries(w.input)
      .filter(([, v]) => typeof v === 'number' || typeof v === 'boolean')
      .map(([k, v]) => `${k}: ${String(v)}`),
    ...(w.files.length > 0 ? ['', 'The files it is given:', ...w.files.map((f) => `- ${f}`)] : []),
    ...(w.pictures.length > 0 ? ['', `Open these first: ${w.pictures.join(', ')}.`] : []),
    '',
    'THE WORDS, from here',
    wordsIn(w.input),
    'to here.',
    '',
    `What the film's plan says, which the model does not see:`,
    filmText(w.plan),
    ...w.plan.scenes.map(sceneText),
    ...(w.register ? ['', w.register] : []),
    ...(w.causes.length > 0 ? ['', 'What happens in the white model, and what causes it:', ...w.causes.map((c) => `- ${c}`)] : []),
    '',
    `Judge ${asked.length === of.length ? 'all of these' : 'these; the others are settled'}:`,
    ...asked.map((q) => `${q.n}. ${q.text}`),
  ].join('\n')

// Judges the words of a clip, and of a picture or sound whether anything comes in that does not belong. A thing made again under the same name goes on from what was settled before.
export async function reviewWords(root: string, w: Words, judge: Judge, signal?: AbortSignal): Promise<Found & { asked: boolean }> {
  const text = wordsIn(w.input)
  const shots = w.whole ? w.plan.scenes.flatMap((s) => s.shots) : []
  const parts: Question[] =
    shots.length > 0
      ? shots.flatMap((shot, i) => OF_CLIP.map((a) => ({ key: hash(a, shotText(shot)), text: `Shot ${i + 1}. ${ASPECTS[a]}.` })))
      : OF_CLIP.map((a) => ({ key: hash(w.title, a), text: `${ASPECTS[a]}.` }))
  const carried = { key: hash('carried', text, ...w.files), text: CARRIED }
  const noted = w.still ? [] : await wantedOfFilm(root, judge, signal)
  const questions = w.still
    ? [carried]
    : [
        ...parts,
        carried,
        { key: hash('held', text), text: HELD },
        { key: hash('body', text), text: BODY_IN_WORDS },
        ...(w.counted ? [{ key: hash('count', text, ...w.files), text: COUNT_IN_WORDS }] : []),
        ...(noted.length > 0 ? [{ key: hash('noted', text, ...noted), text: NOTED(noted) }] : []),
        {
          key: hash(text, ...w.files),
          text: 'All of it together: the words agree with themselves, with every file they are given and with the plan, every file is told what it is for, and everything they ask for can happen.',
        },
      ]
  const { known, keep } = keptIn(
    root,
    `${w.still ? 'still' : 'words'}-${hash('video', w.title, ...w.plan.scenes.map((s) => s.title))}`,
    'words',
    w.called ?? w.title,
  )
  const { open, left, note } = await judgeOpen({
    // The version after the first clip has its three rounds again. Until that clip is there they stay used up, since the
    // gateway may fail it.
    known: known.first && !w.first ? { ...known, rounds: 0 } : known,
    keep: (now, whole) => keep({ ...now, first: w.first || undefined }, whole),
    questions,
    words: text,
    instructions: w.still ? CARRY_JUDGE : WORDS_JUDGE,
    message: (asked) => wordsText(w, asked, questions),
    judge: w.still || w.first ? (...given) => judge(...given) : judge,
    signal,
  })
  // A picture or sound is looked at once it is there: turned down that often, its words go through, and nobody is asked.
  if ((w.still || w.first) && note) return { open: '', left: told([...open, ...left]), asked: false }
  return { open: told(open, note), left: told(left), asked: note !== '' }
}

// What was seen before a scene had its sample and held nothing back, for the user to look at with the sample.
export const notedBefore = (root: string, scene: string): string =>
  told(
    reviewsOf(root)
      .filter((r) => r.title === scene && (once(r.stage) || r.stage === 'words'))
      .flatMap((r) => r.left.filter((x) => x.weight !== 'minor' && !x.accepted).map((x) => ({ text: r.stage, ...x }))),
  )

export interface Look {
  // What it is made to be, a scene or a person, by which its tries are counted together; `cast`: a picture or voice of
  // somebody or something every scene shares.
  subject: string
  cast: boolean
  title: string
  prompt: string
  files: string[]
  // What there is to look at, a line for each picture or sheet, saying what it shows.
  pictures: string[]
  // What is heard in it, second by second; null when it has no sound or nobody could hear it.
  heard: string | null
  given: string[]
  plan: Plan
  // The shots of the clip, each with its seconds; none for a picture or a sound.
  shots: string[]
  // What there is to be seen of the film's list in each of them; none while nothing is listed.
  counted?: string[] | undefined
  causes: string[]
  // The things and places seen in a clip that have a picture, and which of theirs it was made from.
  looks?: { name: string; files: string[] }[] | undefined
  // Looked at by somebody as their own.
  own?: Owned | undefined
}

// How much of what somebody found about themself still holds the work back: the director has the last word on it, so
// once it was turned down as often as anything is, it is only told.
const holding = (l: Kept & { by?: string | undefined }, strict?: boolean): ReviewRecord['left'] => (l.by && l.rounds >= ROUNDS ? [] : heldBackBy(l, strict))

// How what was made for one subject stands: which files the last look was at, besides what every review keeps.
const LookedSchema = KeptSchema.extend({ files: z.array(z.string()) })
const lookFile = (root: string, subject: string): string => join(folder(root), `made-${hash(subject)}.json`)
function looked(file: string): z.infer<typeof LookedSchema> | null {
  try {
    return LookedSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    return null // nothing was looked at
  }
}

// Has somebody who did not make it look at and read what is heard of a picture, clip or sound.
export async function lookAt(root: string, l: Look, judge: Judge): Promise<Found & { proposed: Proposal[] }> {
  const clip = l.heard === null ? OF_CLIP.filter((a) => a !== 'sound') : OF_CLIP
  const parts = l.own
    ? asksOf(l.own, l.heard !== null)
    : l.shots.length > 0
      ? l.shots.flatMap((shot) => clip.map((a) => `${shot} ${ASPECTS[a]}.`))
      : l.pictures.length > 0
        ? OF_PICTURE.map((a) => `${ASPECTS[a]}.`)
        : Object.values(HEARD).map((about) => `${about}.`)
  const noted = l.shots.length > 0 && (!l.own || l.own.name === DIRECTOR) ? await wantedOfFilm(root, judge) : []
  if (l.own && noted.length > 0) parts.push(NOTED(noted))
  // Each try is judged whole, and is one more round of the same subject.
  if (l.shots.length > 0 && !l.own)
    parts.push(
      BODY_IN_CLIP,
      ...(l.counted?.length ? [COUNT_IN_CLIP(l.counted)] : []),
      THINGS_IN_CLIP,
      WEATHER_IN_CLIP,
      EMPTY_IN_CLIP,
      LETTERS_IN_CLIP,
      ...(noted.length > 0 ? [NOTED(noted)] : []),
      ...(l.looks ?? []).map((x) => asOnPicture(x.name, x.files)),
    )
  const questions: Question[] = parts.map((text) => ({ key: hash(...l.files, text), text }))
  const file = lookFile(root, l.subject)
  const before = looked(file)
  const { open, left, proposed } = await judgeOpen({
    questions,
    own: l.own && { proposes: l.own.of === 'clip' && proposes(l.own.name) },
    known: {
      ...unjudged(l.cast ? 'cast' : 'sample', l.title),
      history: before?.history ?? [],
      rounds: before?.rounds ?? 0,
      proposals: before?.proposals ?? [],
    },
    keep: (kept) => {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, JSON.stringify({ ...kept, files: l.files, ...(l.own ? { by: l.own.name } : {}) }, null, 1))
    },
    instructions: [...(l.own ? [ownerJudge(l.own.name)] : []), ...(l.own?.name === DIRECTOR ? [] : [LOOK_JUDGE])].join('\n\n'),
    message: () =>
      [
        `It is: ${l.title}.`,
        ...(l.own ? ['', l.own.about] : []),
        ...(l.shots.length > 0 && l.own ? ['', 'Its shots:', ...l.shots.map((x) => `- ${x}`)] : []),
        ...(l.pictures.length > 0 ? ['', 'What to look at:', ...l.pictures.map((p) => `- ${p}`)] : []),
        ...(l.heard === null ? [] : ['', 'What is heard in it:', l.heard]),
        ...(l.given.length > 0 ? ['', 'What it was made from, to hold it against:', ...l.given.map((g) => `- ${g}`)] : []),
        '',
        'THE WORDS it was made from, from here',
        l.prompt,
        'to here.',
        '',
        filmText(l.plan),
        ...l.plan.scenes.map(sceneText),
        ...(l.causes.length > 0
          ? [
              '',
              'What happens in the white model, and what causes it; look whether each happens here at that moment, and whether its cause is there:',
              ...l.causes.map((c) => `- ${c}`),
            ]
          : []),
        '',
        judged(
          questions.map((q, i) => ({ ...q, n: i + 1 })),
          questions,
        ),
      ].join('\n'),
    judge,
  })
  return { open: told(open), left: told(left), proposed }
}

// What was found wrong with a file that was made and has not been let go; null when nothing holds it back. `strict`: from
// being made in its full size, which waits for more than what is made next.
export function wrongWith(root: string, file: string, strict?: boolean): string | null {
  if (!existsSync(folder(root))) return null
  for (const name of readdirSync(folder(root)).filter((f) => f.startsWith('made-'))) {
    const l = looked(join(folder(root), name))
    const wrong = l?.files.includes(file) ? holding(l, strict) : []
    if (wrong.length > 0) return told(wrong.map((x) => ({ text: l!.by ? foundBy(l!.by) : l!.title, ...x })))
  }
  return null
}

export const lastLookedAt = (root: string, subject: string): string[] => looked(lookFile(root, subject))?.files ?? []

// Whether somebody has looked at a file since then, in milliseconds.
export const lookedSince = (root: string, file: string, then: number): boolean =>
  existsSync(folder(root)) &&
  readdirSync(folder(root)).some(
    (f) => f.startsWith('made-') && statSync(join(folder(root), f)).mtimeMs >= then && looked(join(folder(root), f))?.files.includes(file),
  )

// The user takes a file as it is, whatever was found; false when nothing holds it back. `own`: the director does, and only
// what those seen in it found about themselves.
export function letGo(root: string, file: string, own = false): boolean {
  let found = false
  if (existsSync(folder(root)))
    for (const name of readdirSync(folder(root)).filter((f) => f.startsWith('made-'))) {
      const at = join(folder(root), name)
      const l = looked(at)
      if (!l?.files.includes(file) || (own && !l.by) || heldBackBy(l, true).length === 0) continue
      writeFileSync(at, JSON.stringify({ ...l, rounds: 0, left: l.left.map((x) => ({ ...x, accepted: true })) }, null, 1))
      found = true
    }
  return found
}

// The user takes something in the words of a clip as it is: it is judged again with that known; false when they were never judged.
export function letGoInWords(root: string, clip: string, point: string): boolean {
  if (!existsSync(folder(root))) return false
  let found = false
  for (const name of readdirSync(folder(root)).filter((f) => /^(words|still)-/.test(f))) {
    const at = join(folder(root), name)
    const read = KeptSchema.safeParse(JSON.parse(readFileSync(at, 'utf8')))
    if (!read.success || read.data.title !== clip) continue
    writeFileSync(at, JSON.stringify({ ...read.data, rounds: 0, taken: [...read.data.taken, point] }, null, 1))
    found = true
  }
  return found
}

// Asks the user once a subject has been made three times and was wrong each time, before the next one is paid for; what
// the agent is told when it is not to be made again. A moment or a view of a place painted twice is good enough for the
// sample once nothing severe is wrong with it. It is painted `again` only for what has happened since: the user spoke, a
// picture it is made from was replaced, or a clip was made from it and showed what is wrong. What is to be the `base`
// picture passes its faults on to everything drawn from it, so while something major is left it may be mended twice more.
export async function askBeforeNext(root: string, subject: string, judge: Judge, signal?: AbortSignal, again?: string, base = false): Promise<string | null> {
  const file = lookFile(root, subject)
  const l = looked(file)
  const last = l?.history.at(-1)?.at ?? ''
  const reason = again && l && (heldBackBy(l).length > 0 || heardSince(root, l.files, last))
  const twice = l && !reason && /^(moment|view) /.test(subject) && l.history.length >= (base && l.left.some((x) => x.weight === 'major' && !x.accepted) ? 4 : 2)
  const view = subject.startsWith('view ')
  if (twice && !view && heldBackBy(l).length > 0)
    return `Not generated: this moment has been painted ${l.history.length} times and something severe was wrong with it each time. A clip made from the white model needs no picture of its moments: the white model has where everything is, and the base pictures what it looks like. Leave ${l.files.join(', ')} out and go on. Only when a clip has to start from this very picture, or the user wants it, say what is different this time in \`again\`.`
  if (twice && heldBackBy(l).length === 0)
    return `Not generated: this ${view ? 'view of the place' : 'moment'} has been painted ${l.history.length} times, and nothing severe is wrong with ${l.files.join(', ')}. ${view ? 'Hold it and the view that was in use before against the base picture, lamp, walls, door and furniture, put the one that is more like it in use, say in the words where small things stand,' : 'Use that one'} and go on to the sample, where what is left shows in movement. Small things the review left are no reason to paint it another time. When the user wants it otherwise, a picture it is made from has been replaced, or a clip made from it came out wrong because of it, say that in \`again\`.`
  if (!l || l.rounds < ROUNDS || heldBackBy(l).length === 0 || !judge.user) return null
  // They have seen what came back and spoken since: that is the answer, and asking again would only make them wait.
  if (spokenSince(root, last)) {
    writeFileSync(file, JSON.stringify({ ...l, rounds: 0 }, null, 1))
    return null
  }
  const { goOn, said } = await judge.user(
    {
      stage: l.stage,
      title: l.title,
      left: heldBackBy(l).map((x) => ({ key: '', text: l.title, found: x.mend, holds: false, ...x })),
      given: `The files: ${l.files.join(', ')}`,
    },
    signal,
  )
  if (goOn) for (const f of l.files) letGo(root, f)
  else writeFileSync(file, JSON.stringify({ ...l, rounds: 0 }, null, 1))
  if (goOn) return `Not generated: it has been made ${ROUNDS} times, so the user was asked, and takes ${l.files.join(', ')} as it is. Go on with that.`
  return said
    ? `Not generated yet: it has been made ${ROUNDS} times and was wrong each time, so the user was asked. They say: "${said}". Change what that asks for, and then call generate again.`
    : null
}

export interface DrawnLook {
  title: string
  file: string
  // Another one for every rendering that is another picture.
  mark: string
  // Which shot of its scene it is, and how long.
  shot: string
  pictures: string[]
  // Pictures of the finished scene it goes into, when there are any.
  beside: string[]
  plan: Plan
}
export async function lookAtDrawn(root: string, d: DrawnLook, judge: Judge, signal?: AbortSignal): Promise<Found> {
  const at = lookFile(root, `drawn ${d.file}`)
  const questions = DRAWN.map((text) => ({ key: hash(d.mark, text), text }))
  const { open, left } = await judgeOpen({
    questions,
    known: { ...(looked(at) ?? unjudged('sample', d.title)), seen: [] },
    keep: (kept) => {
      mkdirSync(dirname(at), { recursive: true })
      writeFileSync(at, JSON.stringify({ ...kept, files: [d.file] }, null, 1))
    },
    instructions: DRAWN_JUDGE,
    message: (asked) =>
      [
        `It is ${d.shot}`,
        '',
        'Its pictures:',
        ...d.pictures.map((p) => `- ${p}`),
        ...(d.beside.length > 0
          ? ['', 'The scene it goes into, as it was finished last; an older version of this shot can be in it:', ...d.beside.map((p) => `- ${p}`)]
          : []),
        '',
        filmText(d.plan),
        ...d.plan.scenes.map(sceneText),
        '',
        judged(asked, questions),
      ].join('\n'),
    // Drawing it again costs nothing, so nobody is asked whether to.
    judge: (...given) => judge(...given),
    signal,
  })
  return { open: told(open), left: told(left) }
}

export interface FilmScene {
  title: string
  file: string
  seconds: number
  pictures: string[]
  heard: string | null
  script: string
  // Moments of it beside its white model; none for a scene that has no white model.
  beside: string[]
}
export const filmMark = (files: string[]): string => hash(...files)
// Whether the film, made of these files, has been judged as it is and nothing holds it back.
export function filmHolds(root: string, files: string[]): boolean {
  const holds = ({ known }: Pick<Judging, 'known'>, by?: string): boolean =>
    Object.keys(known.verdicts).some((k) => k.startsWith(filmMark(files))) && ((by && known.rounds >= ROUNDS) || heldBackBy(known).length === 0)
  const { agents } = readLibrary(loadRecords(root))
  // Whoever is not in the film any more has nothing to say of it.
  const own = reviewsOf(root).flatMap((r) => (r.stage === 'film' && r.by && (r.by === THINGS || agents.some((a) => a.boundEntityId === r.by)) ? [r.by] : []))
  return holds(keptIn(root, 'film', 'film', '')) && own.every((by) => holds(keptIn(root, `film-own-${hash(by)}`, 'film', '', by), by))
}

// The film told by somebody who has read nothing about it, which whoever knows the plan cannot do.
const VIEWER = `You judge whether a film can be understood, by watching it and telling it. You know nothing about it, and nobody will tell you more: that is what you are asked for. Open every picture first, in order, and read what is heard with them. Then answer once with the judge tool, in the language that is spoken or written in the film: the story as you understood it, who these people are, what happens, why, and how it ends, in three to six sentences; and what you did not understand, took for something else only to find out later, or had to guess. Guess nothing silently. Then end.`
const ToldSchema = z.object({
  story: z.string().min(1).describe('The story as you understood it'),
  unclear: z.array(z.string()).describe('What you did not understand or had to guess, each with the part and second; none when there is nothing'),
})
async function toldBlind(scenes: FilmScene[], judge: Judge, signal?: AbortSignal): Promise<string> {
  let said = ''
  await judge(
    VIEWER,
    scenes
      .map((s, i) => `Part ${i + 1}, ${s.seconds.toFixed(1)} s. Pictures: ${s.pictures.join('; ')}.\nWhat is heard in it:\n${s.heard ?? '(nothing)'}`)
      .join('\n\n'),
    {
      schema: ToldSchema,
      take: (raw) => {
        const { story, unclear } = ToldSchema.parse(raw)
        said = [story, ...unclear.map((u) => `- not clear: ${u}`)].join('\n')
        return 'Thank you. End now.'
      },
    },
    signal,
  )
  return said
}

export const filmScenes = (scenes: FilmScene[]): string[] =>
  scenes.map(
    (s, i) =>
      `Scene ${i + 1} "${s.title}", ${s.file}, ${s.seconds.toFixed(1)} s. Pictures: ${s.pictures.join('; ')}.\n${s.beside.length > 0 ? `Beside its white model: ${s.beside.join('; ')}\n` : ''}What is heard in it:\n${s.heard ?? '(it has no sound, or nobody could hear it)'}\nIts script:\n${s.script}\n`,
  )

// `seen`: the film as somebody told it who had read nothing about it; empty when it was judged before.
export async function reviewFilm(
  root: string,
  plan: Plan,
  scenes: FilmScene[],
  judge: Judge,
  meant: string[] = [],
  signal?: AbortSignal,
): Promise<Found & { seen: string }> {
  let seen = ''
  const mark = filmMark(scenes.map((s) => s.file))
  const noted = await wantedOfFilm(root, judge, signal)
  const questions = [
    'The joins: from the last picture of each scene to the first of the next, a viewer knows at once where and when they are, and nothing jumps that should go on (people, clothes, things, light, hour).',
    'The people: everyone is the same person in every scene, by face, hair, build, clothes and what they carry, unless the story changes it.',
    'The voices: everyone speaks with the same voice in every scene, as far as what was heard tells, and every line of the script is said, whole, once, by the right person.',
    'The places and the style: a place seen twice is the same place, and all scenes belong to one film in kind of picture, colour and light.',
    'The sound: loudness, ambience and music go on over the cuts or end where they should; nothing breaks off, and music is where the plan has it.',
    'The pace: every scene has the time it needs and no more, and the film neither rushes past what matters nor stands still.',
    'The story: somebody who sees only this, and has read nothing, understands who these people are, what happens, why, and how it ends. Somebody like that has watched it, and what they told is given: hold it against the script. Whatever that viewer missed, mixed up or had to guess, and the story needs, does not hold; whatever the film leaves open on purpose does.',
    'Words on the screen: titles and subtitles, if there are any, are spelled right, can be read in the time they stand, and say what is spoken.',
    ...scenes.flatMap((s, i) =>
      s.beside.length > 0
        ? [
            `Scene ${i + 1} "${s.title}" beside its white model: everybody and everything is where the white model has them, at the same side and end of what they are at.`,
          ]
        : [],
    ),
    CUTS_IN_FILM,
  ].map((text, i) => ({ key: `${mark}-${i}`, text }))
  // What is pinned later is asked of the same film.
  if (noted.length > 0) questions.push({ key: `${mark}-${hash('noted', ...noted)}`, text: NOTED(noted) })
  const { open, left, note } = await judgeOpen({
    ...keptIn(root, 'film', 'film', ''),
    questions,
    instructions: FILM_JUDGE,
    message: async (asked) => {
      seen = await toldBlind(scenes, judge, signal)
      return [
        filmText(plan),
        '',
        `What somebody told who watched it and had read nothing:\n${seen || '(nobody has)'}\n`,
        ...filmScenes(scenes),
        saidOn(meant),
        '',
        judged(asked, questions),
      ].join('\n')
    },
    judge,
    signal,
  })
  return { open: told(open, note), left: told(left), seen }
}
