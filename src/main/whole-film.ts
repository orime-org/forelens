import { heldBackBy, ROUNDS, THINGS } from '../shared/review.js'
import { readLibrary } from '../shared/workspace/pictures.js'
import { z } from 'zod'
import { loadRecords } from './chat-log.js'
import { hash, judged, keptIn, reviewsOf, savedAt, saidOn, type Found } from './film-review.js'
import { judgeOpen, told, type Judge, type Judging } from './judging.js'
import { filmText, type Plan } from './plan.js'
import { NOTED, wantedOfFilm } from './pointed-out.js'
import { BY_EAR, CUTS_IN_FILM } from './review-questions.js'

// The film as a whole, once every scene of it is made.

const FILM_JUDGE = `You judge a finished film as its first viewer: every scene of it is made, one after the other. You took no part in it. Look at what shows when its scenes stand together, and at whether each still stands where the film was planned. Open every picture first, in order.

Some pictures have a frame of the white model at the left and the same moment of the clip at the right, with the outlines of the white model on it in red. The white model is the scene as it was built and judged, and the scenes that play in one place are built in the same one: it settles where everybody and everything is. Say for each of these pictures, first from the left half alone and then from the right half alone, who is at which side, end or corner of what, in front of or behind what, and facing where; then hold the two against each other, and against the other scenes in that place. Light, faces and how finely a thing is made are not the white model's to say. Somebody who sits, stands or goes on another side of a thing than there is severe.

What is heard was written down for you by somebody who listened to each scene and was not told what it should be. A word written with another character that sounds the same is the same word.${BY_EAR}

The film is the files of its scenes named below, and nothing else: that is what the user plays and takes out. What was mended in another file, such as a version of the whole film put together beside them, is not in the film; judge the scenes as they are, and call it major when a mend stands only there.

Say only what you see or read there, with the scene and the second. For what does not hold, say in mend in which scene it is mended and what it comes from: the script, a picture or voice it was made from, the white model, or how the clips are joined.`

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
export const filmMark = (root: string, files: string[]): string => hash(...files.map((f) => `${f}@${savedAt(root, f)}`))
// Whether the film, made of these files, has been judged as it is and nothing holds it back.
export function filmHolds(root: string, files: string[]): boolean {
  const holds = ({ known }: Pick<Judging, 'known'>, by?: string): boolean =>
    Object.keys(known.verdicts).some((k) => k.startsWith(filmMark(root, files))) && ((by && known.rounds >= ROUNDS) || heldBackBy(known).length === 0)
  const { agents } = readLibrary(loadRecords(root))
  // Whoever is not in the film any more has nothing to say of it.
  const own = reviewsOf(root).flatMap((r) =>
    r.stage === 'film' && r.title === '' && r.by && (r.by === THINGS || agents.some((a) => a.boundEntityId === r.by)) ? [r.by] : [],
  )
  return holds(keptIn(root, 'film', 'film', '')) && own.every((by) => holds(keptIn(root, `film-own-${hash(by)}`, 'film', '', by), by))
}

// The film told by somebody who has read nothing about it, which whoever knows the plan cannot do.
const VIEWER = `You judge whether a film can be understood, by watching it and telling it. You know nothing about it, and nobody will tell you more: that is what you are asked for. Open every picture first, in order, and read what is heard with them. Then answer once with the judge tool, in the language that is spoken or written in the film: the story as you understood it, who these people are, what happens, why, and how it ends, in three to six sentences; and what you did not understand, took for something else only to find out later, or had to guess. Guess nothing silently. Then end.`
const ToldSchema = z.object({
  story: z.string().min(1).describe('What you are asked to tell, as you understood it'),
  unclear: z.array(z.string()).describe('What you did not understand or had to guess, each with where; none when there is nothing'),
})
const filmBlind = (scenes: FilmScene[], judge: Judge, signal?: AbortSignal): Promise<string> =>
  toldBlind(
    VIEWER,
    scenes
      .map((s, i) => `Part ${i + 1}, ${s.seconds.toFixed(1)} s. Pictures: ${s.pictures.join('; ')}.\nWhat is heard in it:\n${s.heard ?? '(nothing)'}`)
      .join('\n\n'),
    judge,
    signal,
  )
// A thing a story hangs on, such as a photograph, a letter or a sign, is understood by who made it and by nobody else.
const THING_VIEWER = `You judge whether a thing in a film can be recognised, by looking at its picture, as small as a film shows it, and telling what you see. You know nothing about it or what it is for, and nobody will tell you more: that is what you are asked for. Open the picture first. Then answer once with the judge tool, in the language of the question you get: what the thing is, in a few words; and when something is shown or written on it, a photograph, a drawing, a letter, a sign, a dial, what that is: who is on it, how old they seem, what each of them does with their hands and where they look, what is between them, or what the words say, letter by letter. And what you could not make out or had to guess. Guess nothing silently. Then end.`
export const thingBlind = (pictures: string[], question: string, judge: Judge): Promise<string> =>
  toldBlind(THING_VIEWER, `${question}\n${pictures.map((f) => `- ${f}`).join('\n')}`, judge)
async function toldBlind(instructions: string, message: string, judge: Judge, signal?: AbortSignal): Promise<string> {
  let said = ''
  await judge(
    instructions,
    message,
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

export interface EditedFilm {
  title: string
  // What tells one export from the next.
  mark: string
  // Its pictures and what is heard in it, a line for each scene.
  before: string[]
}
const EDITED =
  'The editing: held against the film before it, nothing has gone missing, every scene, line and subtitle is there and in its order, unless it is said that it was cut on purpose; what was added (titles, effects, transitions, colour, music) covers no face and no word, can be read in the time it stands, and no frame is black, empty or torn.'
// `seen`: the film as somebody told it who had read nothing about it; empty when it was judged before.
export async function reviewFilm(
  root: string,
  plan: Plan,
  scenes: FilmScene[],
  judge: Judge,
  meant: string[] = [],
  signal?: AbortSignal,
  // The film as it came back from an editing program, and what there was before it.
  edited?: EditedFilm,
): Promise<Found & { seen: string }> {
  let seen = ''
  const mark = edited
    ? hash(edited.mark)
    : filmMark(
        root,
        scenes.map((s) => s.file),
      )
  const noted = await wantedOfFilm(root, judge, signal)
  const questions = [
    ...(edited ? [EDITED] : []),
    'The joins: from the last picture of each scene to the first of the next, a viewer knows at once where and when they are, and nothing jumps that should go on (people, clothes, things, light, hour).',
    'The people: everyone is the same person in every scene, by face, hair, build, clothes and what they carry, unless the story changes it.',
    'The voices: everyone speaks with the same voice in every scene, as far as what was heard tells, and every line of the script is said, whole, once, by the right person.',
    'The places and the style: a place seen twice is the same place, and all scenes belong to one film in kind of picture, colour and light.',
    'The sound: loudness, ambience and music go on over the cuts or end where they should; nothing breaks off, and music is where the plan has it.',
    'The pace: every scene has the time it needs and no more, and the film neither rushes past what matters nor stands still.',
    'The story: somebody who sees only this, and has read nothing, understands who these people are, what happens, why, and how it ends. Somebody like that has watched it, and what they told is given: hold it against the script. Whatever that viewer missed, mixed up or had to guess, and the story needs, does not hold; whatever the film leaves open on purpose does.',
    'Words on the screen: titles and subtitles, if there are any, are spelled right, can be read in the time they stand, and say what is spoken.',
    ...scenes.flatMap((s, i) =>
      !edited && s.beside.length > 0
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
    ...keptIn(root, edited ? 'film-edited' : 'film', 'film', edited?.title ?? ''),
    questions,
    panel: true,
    instructions: FILM_JUDGE,
    message: async (asked) => {
      // Whoever confirms what was found reads the same telling.
      seen ||= await filmBlind(scenes, judge, signal)
      return [
        filmText(plan),
        '',
        `What somebody told who watched it and had read nothing:\n${seen || '(nobody has)'}\n`,
        ...filmScenes(scenes),
        ...(edited ? ['The film before it was edited:', ...edited.before] : []),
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
