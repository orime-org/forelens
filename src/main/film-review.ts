import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { plannedShots } from '../shared/workspace/acting.js'
import { summaryOf, type Breakdown } from '../shared/workspace/breakdown.js'
import { ActingSchema, KeptLookSchema, ScriptSchema, type Acting, StateSchema, type State } from '../shared/workspace/records.js'
import { loadChat } from './chat-log.js'
import { heldBackBy, once, ReviewRecordSchema, ROUNDS, STAGES, type ReviewRecord, type Stage } from '../shared/review.js'
import { judgeOpen, KeptSchema, told, unjudged, type Judge, type Judging, type Kept, type Question } from './judging.js'
import { PRINCIPLES } from './scene-review.js'
import { WHITE_MODEL } from '../shared/white-model.js'
import { OWN, ownJudge, wayOf } from './own-look.js'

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

export interface PlannedScene {
  title: string
  about: string
  place: string
  light: string
  music: string
  shots: { words: string; acting: Omit<Acting, 'shot'>[] }[]
  script: string
  // Who and what looks otherwise here than on their base picture.
  states: State[]
}
export interface Plan {
  // The file the film is made from, when it is not made from a screenplay.
  original?: string | undefined
  style: string
  music: string
  scenes: PlannedScene[]
  // People, places and things that the scenes share, each with its description, and its picture once there is one, which
  // then settles what it looks like.
  // `whose` is the character it belongs to.
  shared: { name: string; words: string; picture?: string | undefined; whose?: string | undefined }[]
}

const lines = (blocks: { type: string; text: string }[]): string => blocks.map((b) => (b.type === 'dialogue' ? `  "${b.text}"` : b.text)).join('\n')

export function planOf(b: Breakdown): Plan {
  return {
    original: b.original,
    style: b.style ?? '',
    music: b.music ?? '',
    scenes: b.scenes.map((s) => {
      const { about, shots } = plannedShots(summaryOf(s))
      return {
        title: s.title,
        about,
        place: s.place,
        light: s.light ?? '',
        music: s.music ?? '',
        script: lines(s.script),
        states: s.states ?? [],
        shots: shots.map((words, i) => ({ words, acting: s.shots[i]?.acting ?? [] })),
      }
    }),
    shared: [
      ...[...b.characters, ...b.places].map((x) => ({ name: x.name, words: x.description })),
      ...b.props.map((x) => ({ name: x.name, words: x.description, whose: x.whose })),
    ],
  }
}

const RecordsSchema = KeptLookSchema.extend({
  scenes: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      summary: z.string().default(''),
      acting: z.array(ActingSchema).default([]),
      states: z.array(StateSchema).default([]),
      light: z.string().default(''),
      music: z.string().default(''),
      set: z.object({ name: z.string() }).nullable().default(null),
    }),
  ),
  script: ScriptSchema,
})
// The plan as the project keeps it; `ids`: only these scenes. Records that cannot be read stop the work: judged against
// an empty plan, everything holds.
export function planIn(records: unknown, ids?: string[]): Plan {
  if (records === null) return { style: '', music: '', scenes: [], shared: [] }
  const { look, scenes, script } = RecordsSchema.parse(records)
  return {
    ...(look ?? { style: '', music: '' }),
    scenes: scenes
      .filter((s) => !ids || ids.includes(s.id))
      .map((s) => {
        const { about, shots } = plannedShots(s.summary)
        return {
          title: s.title,
          about,
          place: s.set?.name ?? '',
          light: s.light,
          music: s.music,
          script: lines(script.sections.find((x) => x.sceneId === s.id)?.blocks ?? []),
          states: s.states,
          shots: shots.map((words, i) => ({ words, acting: s.acting.flatMap(({ shot, ...a }) => (shot === i + 1 ? [a] : [])) })),
        }
      }),
    shared: [],
  }
}

const actingText = (acting: Omit<Acting, 'shot'>[]): string[] =>
  acting.map((a) => `    ${a.name} does: ${a.does || '(nothing said)'} | feels: ${a.feels || '(nothing said)'}`)
export const shotText = (shot: PlannedScene['shots'][number]): string => [shot.words, ...actingText(shot.acting)].join('\n')
const sceneText = (s: PlannedScene): string =>
  [
    `Scene "${s.title}"${s.place ? `, at ${s.place}` : ''}`,
    s.about,
    s.light && `Light: ${s.light}`,
    s.music && `Music: ${s.music}`,
    ...s.states.map(
      (x) =>
        `Not as on the base picture${x.shots ? ` in shot ${x.shots.join(', ')}` : ''}: ${x.name}, as "${x.state}"${x.of ? `, a change of "${x.of}"` : ''}${x.pictured === false ? ' (looks as on that picture; only place, opening, movement or light differ)' : ''}. Changes: ${x.changes}. Stays: ${x.stays}`,
    ),
    ...s.shots.map((shot, i) => `- shot ${i + 1}: ${shotText(shot)}`),
    s.script && `Script:\n${s.script.replace(/^/gm, '  ')}`,
  ]
    .filter(Boolean)
    .join('\n')
const filmText = (p: Plan): string => [p.style && `Style of the film: ${p.style}`, p.music && `Music of the film: ${p.music}`].filter(Boolean).join('\n')

const hash = (...parts: string[]): string => createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 16)
const folder = (root: string): string => join(root, '.forelens', 'reviews')
const keptIn = (root: string, name: string, stage: Stage, title: string, by?: string): Pick<Judging, 'known' | 'keep'> => {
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

const TEST = `The test is always the same. Two people who never speak to each other, and cannot ask, each make it from these words alone. Would what they make be the same in everything a viewer notices? What both would do alike without being told is settled. What each would have to make up is open, however fine the words sound. Work it out: picture two ways of doing it that both obey the words; when somebody watching the film once would tell them apart, because the space, what someone does or feels, or what it looks and sounds like is another, it is open.

What the words do not say is as such things ordinarily are, and both would take it so: a door falls shut, a bell on a door rings when it opens, shoes are heard on wood. How a thing works inside is nobody's question. Only where the ordinary way leaves two that look different, or where this film needs another, do the words have to say it.

It is open too when the words
- contradict each other, or something else you are given;
- ask for what cannot happen. Everything follows from these principles:
${PRINCIPLES}
- name an idea nobody can see or hear ("tense", "beautiful", "sad") without what shows it.

The words are not equally fine everywhere. Where bodies and things are, how they get from one place or posture to another, what touches, holds and moves what: all of it has to be settled, since whoever makes it cannot know, and a guess is a mistake. How somebody plays a feeling on the spot, with their face, breath and small movements, is theirs: once the feeling, its strength and one sign of it are there, it is settled, and two who play it differently have both done what was asked. Only where a shot stands on a face, near enough to be read, and the feeling turns into another in it or is hidden behind the words or a smile, do the words also have to say what brow, eyes and mouth change from and to, since one sentence is played as the smile alone. Never ask for more of it, nor for this in a shot that is wider, from behind, or has one plain feeling.

Not open: a difference nobody would notice while the film runs; how a thing is built or fixed on; a fraction of a second, unless something no longer fits in; which finger; exact metres, lens numbers and frames; how it is worded; whether you would have made the film another way. What the story, the style and the user's own choices are is not yours to judge. Where nothing of the kind is there (nobody is seen, nothing moves), it is settled.

Look for what is missing: nobody needs you to say that it is good. But every point you raise costs a round of work, so raise what a viewer would see, and say in mend what exactly is left open, the two ways it could go, and words that would settle it: the plainest way it would really happen, in one short sentence. They bring in no thing, part or movement that was not there, since each of those would have to be settled again.`

// The words come before what is made from them. Held against the old white model, a changed plan could never pass, and
// the white model waits for the plan.
const WORDS_FIRST =
  'You judge the words. Sets, white models, pictures and clips that are already in the project were made from an earlier writing of them and are brought in line once the words are settled: that one of them shows something else is no fault of the words, so do not go and compare. A picture that settles the looks of someone or something settles only those: where the words say how it opens, moves or stands, the words hold.'

const PLAN_JUDGE = `You judge the plan of a film before anything is built from it. You did not write it. Someone will place people and cameras in 3D from these words, someone else will make the pictures, and a video model the clips; none of them can ask.

${WORDS_FIRST}

${TEST}

What is settled elsewhere in what you are given counts for every shot: the style of the film, the light of the scene, the shot before, the script.`

// For whoever looks at a picture and whoever looks at the words it is given with, so that both weigh it alike.
const SHADOW =
  'A dark patch on the floor or a wall that the light and the thing before it account for is the shadow of that thing, however hard its edge and whatever colour its rim: it comes into a clip as a shadow, and is minor at most. It is a mat or a stain only where nothing throws it, or when it has a thickness, a weave or a pattern.'

const WORDS_JUDGE = `You judge the words a model is about to be given to make a picture, a clip or a sound of a film. You did not write them. The model cannot ask: it makes exactly what the words and files say and makes up the rest, and each try is paid for.

${WHITE_MODEL}

${TEST}

A file the words name settles what they say to take from it: a white-model video the camera, the cuts, where people stand, their paths, turns and timing; a picture what someone or something looks like; a voice its timbre. Open the pictures before you judge, beside the white model. All that a picture shows comes into the clip, whatever the words say to leave of it ("only the material" does not hold): a place that ends, stands or opens otherwise than in the white model, a thing drawn into a wall or street of its own, something worn that is on nobody in any picture. Where that would be seen in the clip it is severe, and what mends it is another picture, or this one cut down, not more words. ${SHADOW} Everyone and everything looks as on the one base picture of them, or as in the state the plan has for these scenes, and the words say for each state what is different from the base picture, where and how much, and that all else is as on it. The words have to say who is who in it, and must not tell another story than the file, nor ask to see what the white model leaves outside its frame. Where someone is has three directions, and the words have to settle each of them in every shot, seen from the camera, for each person and each thing they stand at or pass: across the picture (left or right of it), in depth (nearer the camera than it or farther, and what that hides) and in height; and which way they face, what they stand between, and on which side they pass it. The facts from the white model list all of it: go through them one by one. A direction the words leave out is open, however long they are and also when they say to follow the white model. "The chair is behind him to his right" goes by his side, gives one direction, and lets him stand in the seat or on the far side of it. Hold the words and the white model together moment by moment: a chair is seen whole until somebody comes to stand before it, and to ask for the whole chair is wrong only for the time they do. A picture of the place with nobody in it is how it looks before they come and contradicts nothing; one in which the thing stands elsewhere does. What is on somebody or something for a time (snow, rain, dirt, blood, a tear, an open collar) has a place and an amount, and both have to be settled, by a picture that shows the same in every view or by the words: "snow on the shoulders" is open. Where pictures of a clip this one is cut to are given, hold every picture and the words against them, piece by piece from head to foot and round the room: snow, clothes, what they carry, hair, walls, furniture, what lies on the table, light. What this clip would show otherwise jumps at the cut, and is severe unless the story changes it between the two. Hands are not in a white model: every hand that is seen on a thing needs the words to say on which side of it, at which part, and what is in front of the hand as the camera sees it. Hold that against the picture of the thing too: a grip that sits on wood hides the hand on its far side, also where the white model has a pane. Words that ask to see a hand something solid hides ask for what cannot be, and it comes out on the near side: that is severe. What the plan says and the words leave out is open: the model never sees the plan.

Where a clip made before from some of the same files is given, it shows what those files bring. What such a picture might bring in, and did not bring in there, is not to be feared of it now and holds nothing back. What did go wrong there goes wrong again unless the words, the white model or another file now answer it.

Give in "words" the pieces of the prompt that settle it, copied exactly (the {{ref:…}} mark for what a file settles).`

const LOOK_JUDGE = `You judge a picture or clip that a model made for a film. You did not make it, and the one who did wants to go on. Open every picture you are given first, and look for what is wrong in it before you look for what is right.

${WHITE_MODEL}

For every question hold what is really seen against what was asked: the prompt, the plan, the white model, the pictures of people and places. Where the white model stands beside the clip, the red lines are its outlines at that moment: hands, cloth and faces may leave them; a table edge, a person's place, size and side may not. The lines do not tell who is in front: see in the white model itself, for each person and each thing they stand at or pass, where they are across the picture, in depth and in height, and which covers which, and hold the clip against all three in every shot. Someone who stands inside a chair, or on the other side of it than in the white model or in the shot before, is severe. The white model has been judged and settles the camera: what its frame cuts off, how near it is and when it cuts is as agreed, and a clip that shows the same holds, whatever the words or the plan want to see besides. And whatever was asked, it has to be possible. Everything follows from these principles:
${PRINCIPLES}
A picture named as the base picture of somebody or something, a person, a place or a thing, is what every other picture and clip of them is held against, side by side and part by part, and not only the picture it was made from: only what the plan puts under "Changes" for that state may differ, and what it puts under "Stays" is looked for one by one (for another age the shape of the eyes, the ears, the marks; for an overturned table its wood, its size, the scratches it had). Whatever else differs is severe, in a picture as in a clip, when a viewer would take it for somebody or something else or for another room: a pack of another build, a mat or a lamp that is gone or somewhere else. So is a thing the white model has elsewhere at that moment or leaves outside its frame. A picture is filmed as it is, and no word of the prompt mends it. What differs less is major. A thing is built as the white model has it, also on its base picture: the same parts, as wide, high, deep and thick to each other as the sizes given say, a narrow edge narrow, since a hand has to be seen past it; and it stands alone, with nothing of its surroundings that would come into every clip. Where two pictures in use build or colour one thing differently, the door in the picture of the place and the picture of the door, one of them is wrong, whichever was there first: say which goes against the white model. ${SHADOW} A further view of a place is seen from the camera of the still of the set it was painted over: its angle and what its frame cuts off are held against that still and not against the base picture. Pictures of other moments of the same scene are held against this one in the same way, since one clip is given them all: where two differ, say which of them goes against the base picture or the white model, and only when it is this one does it not hold.
Go over each person piece by piece, cap, hair, collar, left shoulder, right shoulder, sleeves, front, back, what they carry, trousers, shoes, and say of each what lies on it, where and how much: snow, wet, dirt, blood, wear. A picture that shows one person several times has to show the same each time, and the same as the other pictures of them you are given; so does a clip, and so does the clip it is cut to, where pictures of that are given, for people and for the room: walls, furniture, what lies on the table, light. Thick snow on a shoulder in one and flakes in the other is major in a picture of a person, since every clip takes one or the other by chance, and severe between two clips that are cut together, unless the story changes it in between. "The same clothes" is no answer to this.
Follow each person and each thing from picture to picture: what has moved, and what moved it? What is suddenly somewhere else, another size, doubled or gone? Which hand, how many fingers, which way does the head sit on the neck? Follow each touch from its first picture to its last: it is the same hand on the same part of the thing, on the side where the person is, and it is in front of or behind the thing's edge, pane or grip as it would be there. A hand that is on this side of a door in one picture and on the other in the next has passed through it.

Say only what you see, with the second it is seen at; when the pictures do not show it, say so and let it hold. A difference nobody watching would notice is no fault.

What is heard of a clip or sound was written down for you by somebody who listened to it and was not told what it should be: hold it against the lines and sounds asked for, word for word, who says them, when, and with what feeling. A word written with another character that sounds the same is the same word.

Give in found what is seen or heard, and for what does not hold in mend what is wrong, at which second, and what it comes from: the white model, a picture it was made from, the words of the prompt, or the plan.`

const SCRIPT_JUDGE = `You judge the script of a film before anything is planned from it. You did not write it. Nobody asks you whether you like it: you say where it does not work.

${WORDS_FIRST}

Read it as somebody who knows nothing but what stands there and what a viewer would see and hear. Follow each person: what do they want here, what do they know, what have they just gone through? Then ask of each question whether it is so, and point to the line where it is not.

What the user decided is theirs: what the story is about, how it ends, its tone, and every line that is given to you as the user's own. Such a line you name only when it contradicts another one. A short film may leave much unsaid, as long as what is seen can be understood.`

const LOOK_PLAN_JUDGE = `You judge the look and sound that were settled for a film, before anyone draws, builds or shoots by them. You did not write them. Every picture, clip and piece of music of the film is made from these words by models that cannot ask.

${WORDS_FIRST}

${TEST}`

const FILM_JUDGE = `You judge a finished film as its first viewer: every scene of it is made, one after the other. You took no part in it. Look at what shows when its scenes stand together, and at whether each still stands where the film was planned. Open every picture first, in order.

Some pictures have a frame of the white model at the left and the same moment of the clip at the right, with the outlines of the white model on it in red. The white model is the scene as it was built and judged, and the scenes that play in one place are built in the same one: it settles where everybody and everything is. Say for each of these pictures, first from the left half alone and then from the right half alone, who is at which side, end or corner of what, in front of or behind what, and facing where; then hold the two against each other, and against the other scenes in that place. Light, faces and how finely a thing is made are not the white model's to say. Somebody who sits, stands or goes on another side of a thing than there is severe.

What is heard was written down for you by somebody who listened to each scene and was not told what it should be. A word written with another character that sounds the same is the same word.

Say only what you see or read there, with the scene and the second. For what does not hold, say in mend in which scene it is mended and what it comes from: the script, a picture or voice it was made from, the white model, or how the clips are joined.`

function planQuestions(plan: Plan, s: PlannedScene): Question[] {
  const film = hash(filmText(plan), s.light, s.music, s.place)
  return [
    ...s.shots.flatMap((shot, i) => OF_CLIP.map((a) => ({ key: hash(a, film, shotText(shot)), text: `Shot ${i + 1}. ${ASPECTS[a]}.` }))),
    {
      key: hash(film, sceneText(s)),
      text: 'The scene as a whole: every line and every event of the script is told by a shot; from each shot to the next, people, things, hands, light and sides go on from where they were; nothing said in one place is said otherwise in another; nobody feels or gets ready for what they cannot know yet; where there would be other people, in a street, a class, a restaurant, it is said whether there are any, about how many, and what those near do; and it all fits in its seconds.',
    },
  ]
}

// Each scene is planned and judged by itself, so nobody sees that two of them say something else about the same thing.
const BETWEEN =
  'From scene to scene: whatever is there in more than one of them is the same and works the same way in all: a door opens to the same side, a building, a street and the way from one place to another lie the same way, a thing is where it was left and as it was left, everyone wears and carries what they had on, unless the words say what changed it. How somebody or something looks otherwise for a time, another age, other clothes, a wound, a table lying on its side, a drawn knife with juice on it, stands under "Not as on the base picture" of every scene it is so in, from the shot that brings it about to the one that ends it, and of no other: go through the script for everything that is worn, broken, dirtied, opened, moved, mended or put back, and see whether each stands there, goes on into the scenes after it, and ends where it is put right. Go through each thing, place and person that comes back, and put side by side what every scene says of it.'
const everyScene = (scenes: PlannedScene[]): string => scenes.map(sceneText).join('\n\n')

const saidOn = (meant: string[]): string =>
  meant.length > 0 ? `\nMeant so, or the user's own, with the reason; judge whether it holds:\n${meant.map((m) => `- ${m}`).join('\n')}` : ''
const judged = (asked: (Question & { n: number })[], of: Question[]): string =>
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
  const { open, left, note } = await judgeOpen({
    ...keptIn(root, 'look', 'look', ''),
    questions,
    instructions: LOOK_PLAN_JUDGE,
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
        judged(asked, questions),
      ].join('\n'),
    judge,
    signal,
  })
  return { open: told(open, note), left: told(left) }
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
    ...(part ? [] : cast).map(({ name, words }) => {
      const things = plan.shared.filter((x) => x.whose === name)
      const way = wayOf(
        plan,
        name,
        things.map((x) => x.name),
      )
      return {
        title: name,
        said: `${name}, read by the one who plays them`,
        name: `plan-own-${hash(name)}`,
        stage: 'shots' as const,
        by: name,
        questions: OWN.way.map((text) => ({ key: hash('own', text, words, way), text })),
        about: `You play ${name}: ${words}${things.map((x) => `\nYours, and looked after by you: ${x.name}: ${x.words}`).join('')}\n\nYour way through the film:\n${way}\n\nThe scenes you are in:\n${everyScene(planned.filter((s) => playedIn(s, name)))}`,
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
          instructions: by ? `${ownJudge(by)}\n\n${WORDS_FIRST}` : PLAN_JUDGE,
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

// Shot by shot nobody sees a thing that is on a back in one and on a chair in the next, so each is followed through all.
const HELD =
  'What holds each thing, and what moves it: take every person and every thing that is worn, carried, handled or moved, one by one, from the first second to the last and across every cut, and write its way into found: what holds it (a shoulder, a hand, a table, a hook, the floor), and at which second that changes. Nothing moves, comes off or lands by itself. For a thing that stays, the words say what it stays on, and no phrase can be taken for it going somewhere: "comes to rest", "lands", "is now at" of a pack that is to stay on a back has it leave the back. For one that changes, they say which hand or what else takes it, from where, by which way, where it is set down and when it is let go, in the seconds there are. And each person does what they do as anybody would with what they have on and in their hands: what is in the way of it is taken off or put down first. The model follows such a phrase or finds a way of its own in the middle of the shot, and a thing is then on somebody in one picture and elsewhere in the next: that is severe. Severe is not what stays where it is as anybody would take it, though nobody says so.'

// What a prompt names is painted or heard, whoever wrote it down for another reason.
const CARRIED = `What does not belong in it: go through the words piece by piece and through every file, and ask of each person, place, thing, light, sound, moment and mark whether it is to be seen or heard in this very picture, clip or sound. Whatever is named or shown comes in, whatever the reason it was written down for:
- a person or thing alone on empty ground: any room, furniture, window, lamp or their light, what is far or near, another person; and all of these also when they stand in the style of the film;
- a place with nobody in it: how people look, are built, dressed or feel;
- one moment or clip: people, things and rooms its camera does not see, a list of all there is in the scene, what happens in another shot, before it begins or after it ends;
- a sound: any other voice, music or noise, and what is only to be seen;
- in all of them: a colour or shape of the white model given to somebody or something as their own look, sizes, seconds, names of files, labels and the layout of a reference picture where they could be drawn.
It is no fault to say in a few words what is to be left out ("no room, no text"), to tell which colour of the white model stands for whom, to say what somebody outside the frame causes that is seen or heard inside it, or to say what an empty ground is like. And when a picture is made by changing another one, that one shows what is to be changed: what the words have painted over, covered, replaced or taken away in it is what the work is for and no fault; ask only what of it would still be there afterwards, in a part the words leave as it is. Severe is what somebody looking at it once would see or hear and know that it does not belong: a room or a sofa behind a person who was to stand on empty ground, a person or a thing too many, a face or an act of somebody who is not in this shot, a door that is purple as in the white model, another music. Everything else is minor. Say in mend which words to take out, and which short words stand there instead, when any are needed; how the rest is put, and what could be shown better, is left alone.`
const CARRY_JUDGE = `You judge the words and the files a model is about to be given for a picture or a sound of a film, before it is made. You did not write them. The model knows nothing of the film; it draws or plays what is named and shown. You look for one thing only: what comes in that does not belong there. How good the words are otherwise is not asked, and what they leave open is none of your business. Open the pictures it is given first.`

export interface Words {
  title: string
  // A picture or a sound: only what does not belong in it is looked for, since it is there soon and looked at then.
  still?: boolean | undefined
  // What the user knows it as, where the title is an id.
  called?: string | undefined
  input: Record<string, unknown>
  // What the model is given besides the words, a line for each file, and pictures of what they hold for the judge.
  files: string[]
  pictures: string[]
  // The scenes it is made for; `whole`: it is all of the one scene, so every planned shot of it counts.
  plan: Plan
  whole: boolean
  causes: string[]
}

// Judges the words of a clip, and of a picture or sound whether anything comes in that does not belong. A thing made again under the same name goes on from what was settled before.
export async function reviewWords(root: string, w: Words, judge: Judge, signal?: AbortSignal): Promise<Found & { asked: boolean }> {
  const text = Object.entries(w.input)
    .filter(([, v]) => typeof v === 'string')
    .map(([k, v]) => (k === 'prompt' || k === 'text' ? v : `${k}: ${String(v)}`))
    .join('\n')
  const shots = w.whole ? w.plan.scenes.flatMap((s) => s.shots) : []
  const parts: Question[] =
    shots.length > 0
      ? shots.flatMap((shot, i) => OF_CLIP.map((a) => ({ key: hash(a, shotText(shot)), text: `Shot ${i + 1}. ${ASPECTS[a]}.` })))
      : OF_CLIP.map((a) => ({ key: hash(w.title, a), text: `${ASPECTS[a]}.` }))
  const carried = { key: hash('carried', text, ...w.files), text: CARRIED }
  const questions = w.still
    ? [carried]
    : [
        ...parts,
        carried,
        { key: hash('held', text), text: HELD },
        {
          key: hash(text, ...w.files),
          text: 'All of it together: the words agree with themselves, with every file they are given and with the plan, every file is told what it is for, and everything they ask for can happen.',
        },
      ]
  const { open, left, note } = await judgeOpen({
    ...keptIn(root, `${w.still ? 'still' : 'words'}-${hash('video', w.title, ...w.plan.scenes.map((s) => s.title))}`, 'words', w.called ?? w.title),
    questions,
    words: text,
    instructions: w.still ? CARRY_JUDGE : WORDS_JUDGE,
    message: (asked) =>
      [
        `It is for: ${w.title}${w.still ? '' : ', a clip'}.`,
        ...Object.entries(w.input)
          .filter(([, v]) => typeof v === 'number' || typeof v === 'boolean')
          .map(([k, v]) => `${k}: ${String(v)}`),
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
    judge: w.still ? (...given) => judge(...given) : judge,
    signal,
  })
  // A picture or sound is looked at once it is there: turned down that often, its words go through, and nobody is asked.
  if (w.still && note) return { open: '', left: told([...open, ...left]), asked: false }
  return { open: told(open, note), left: told(left), asked: note !== '' }
}

// What was seen before a scene had its sample and held nothing back, for the user to look at with the sample.
export const notedBefore = (root: string, scene: string): string =>
  told(
    reviewsOf(root)
      .filter((r) => r.title === scene && (once(r.stage) || r.stage === 'words'))
      .flatMap((r) => r.left.filter((x) => x.weight === 'major' && !x.accepted).map((x) => ({ text: r.stage, ...x }))),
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
  causes: string[]
  // Looked at by the one who plays them, `about`: who they are and their way through the whole film.
  own?: { name: string; about: string; of: keyof typeof OWN } | undefined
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
export async function lookAt(root: string, l: Look, judge: Judge): Promise<Found> {
  const clip = l.heard === null ? OF_CLIP.filter((a) => a !== 'sound') : OF_CLIP
  const parts = l.own
    ? OWN[l.own.of].filter((_, i) => l.own!.of !== 'clip' || l.heard !== null || i !== OWN.clip.length - 2)
    : l.shots.length > 0
      ? l.shots.flatMap((shot) => clip.map((a) => `${shot} ${ASPECTS[a]}.`))
      : l.pictures.length > 0
        ? OF_PICTURE.map((a) => `${ASPECTS[a]}.`)
        : Object.values(HEARD).map((about) => `${about}.`)
  // Each try is judged whole, and is one more round of the same subject.
  const questions: Question[] = parts.map((text) => ({ key: hash(...l.files, text), text }))
  const file = lookFile(root, l.subject)
  const before = looked(file)
  const { open, left } = await judgeOpen({
    questions,
    known: { ...unjudged(l.cast ? 'cast' : 'sample', l.title), history: before?.history ?? [], rounds: before?.rounds ?? 0 },
    keep: (kept) => {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, JSON.stringify({ ...kept, files: l.files, ...(l.own ? { by: l.own.name } : {}) }, null, 1))
    },
    instructions: l.own ? `${ownJudge(l.own.name)}\n\n${LOOK_JUDGE}` : LOOK_JUDGE,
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
  return { open: told(open), left: told(left) }
}

// What was found wrong with a file that was made and has not been let go; null when nothing holds it back. `strict`: from
// being made in its full size, which waits for more than what is made next.
export function wrongWith(root: string, file: string, strict?: boolean): string | null {
  if (!existsSync(folder(root))) return null
  for (const name of readdirSync(folder(root)).filter((f) => f.startsWith('made-'))) {
    const l = looked(join(folder(root), name))
    const wrong = l?.files.includes(file) ? holding(l, strict) : []
    if (wrong.length > 0) return told(wrong.map((x) => ({ text: l!.by ? `${l!.by}, by the one who plays them` : l!.title, ...x })))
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
  for (const name of readdirSync(folder(root)).filter((f) => f.startsWith('words-'))) {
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
// sample once nothing severe is wrong with it, until somebody has a reason to paint it `again`.
export async function askBeforeNext(root: string, subject: string, judge: Judge, signal?: AbortSignal, again?: string): Promise<string | null> {
  const file = lookFile(root, subject)
  const l = looked(file)
  const twice = l && !again && /^(moment|view) /.test(subject) && l.history.length > 1
  const view = subject.startsWith('view ')
  if (twice && !view && heldBackBy(l).length > 0)
    return `Not generated: this moment has been painted ${l.history.length} times and something severe was wrong with it each time. A clip made from the white model needs no picture of its moments: the white model has where everything is, and the base pictures what it looks like. Leave ${l.files.join(', ')} out and go on. Only when a clip has to start from this very picture, or the user wants it, say what is different this time in \`again\`.`
  if (twice && heldBackBy(l).length === 0)
    return `Not generated: this ${view ? 'view of the place' : 'moment'} has been painted ${l.history.length} times, and nothing severe is wrong with ${l.files.join(', ')}. ${view ? 'Hold it and the view that was in use before against the base picture, lamp, walls, door and furniture, put the one that is more like it in use, say in the words where small things stand,' : 'Use that one'} and go on to the sample, where what is left shows in movement. When the user wants it otherwise, or a picture it is made from has changed since, say that in \`again\`.`
  if (!l || l.rounds < ROUNDS || heldBackBy(l).length === 0 || !judge.user) return null
  // They have seen what came back and spoken since: that is the answer, and asking again would only make them wait.
  const last = l.history.at(-1)?.at ?? ''
  if (loadChat(root).some((m) => m.from === 'user' && m.at > last)) {
    writeFileSync(file, JSON.stringify({ ...l, rounds: 0 }, null, 1))
    return null
  }
  const { goOn, said } = await judge.user(
    { stage: l.stage, title: l.title, left: heldBackBy(l).map((x) => ({ key: '', text: l.title, found: x.mend, holds: false, ...x })) },
    signal,
  )
  if (goOn) for (const f of l.files) letGo(root, f)
  else writeFileSync(file, JSON.stringify({ ...l, rounds: 0 }, null, 1))
  if (goOn) return `Not generated: it has been made ${ROUNDS} times, so the user was asked, and takes ${l.files.join(', ')} as it is. Go on with that.`
  return said
    ? `Not generated yet: it has been made ${ROUNDS} times and was wrong each time, so the user was asked. They say: "${said}". Change what that asks for, and then call generate again.`
    : null
}

// What a shot drawn by code is judged by; nobody but its author has seen it so far.
const DRAWN = [
  'Words and figures: every word, name, number and unit is spelled as the script and the plan have it, in the language of the film; all of it can be read at the size of a telephone in the time it stands; nothing covers it, cuts it off, runs into it or lies too near the edge.',
  'What is shown: it is what the plan wants of this shot and all of it; what a chart, map or screen says agrees with its figures and is to scale; parts meet where they belong, and none is missing, doubled or half out of the picture unless it is meant to be.',
  'Movement: from picture to picture everything comes, goes and moves as it would in the world of this film; nothing jumps, flickers or freezes halfway, and no stretch is empty or dead unless it lets something sink in.',
  'Style: it belongs to one film with the shots beside it, in kind of picture, colour, light and lettering.',
]
const DRAWN_JUDGE = `You judge a shot of a film that was drawn by code: a title, a map, a screen, an effect or a drawn movement. You did not make it, and the one who did sees what they meant to draw. Open every picture you are given first, in order; each says at which second it is. Look for what is wrong before you look for what is right.

Say only what you see, with the second it is seen at; when the pictures do not show it, say so and let it hold. In mend say what is to be changed on the picture, not in the code.`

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
const filmMark = (files: string[]): string => hash(...files)
// Whether the film, made of these files, has been judged as it is and nothing holds it back.
export function filmHolds(root: string, files: string[]): boolean {
  const { known } = keptIn(root, 'film', 'film', '')
  return Object.keys(known.verdicts).some((k) => k.startsWith(filmMark(files))) && heldBackBy(known).length === 0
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
  ].map((text, i) => ({ key: `${mark}-${i}`, text }))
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
        ...scenes.map(
          (s, i) =>
            `Scene ${i + 1} "${s.title}", ${s.seconds.toFixed(1)} s. Pictures: ${s.pictures.join('; ')}.\n${s.beside.length > 0 ? `Beside its white model: ${s.beside.join('; ')}.\n` : ''}What is heard in it:\n${s.heard ?? '(it has no sound, or nobody could hear it)'}\nIts script:\n${s.script}\n`,
        ),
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
