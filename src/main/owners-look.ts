import { THINGS } from '../shared/review.js'
import { isCharacter, readLibrary } from '../shared/workspace/pictures.js'
import { inOwnWords } from './actors.js'
import { loadRecords } from './chat-log.js'
import { hash, judged, keptIn, saidOn, wordsIn, wordsText, type Words } from './film-review.js'
import { filmMark, filmScenes, type EditedFilm, type FilmScene } from './whole-film.js'
import { allSettled, judgeOpen, told, type Judge, type Judging } from './judging.js'
import { wayOf } from './own-look.js'
import { asksOf, foundBy, ownerJudge, thingsWay } from './owners.js'
import { filmText, type Plan } from './plan.js'
import { registerText } from './register.js'
import { BY_EAR, WORDS_JUDGE } from './review-questions.js'
import { byKey } from '../shared/review.js'
import type { Studio } from './studio.js'
import type { AsActor } from './look-at-made.js'

// What the owners find in the words of a clip and in the whole film, each in their own chat and at the same time as
// somebody who took no part in it. What is severe is sent back like anything else.

export interface OwnersFound {
  open: string
  left: string
  // What each of them said, for the report.
  said: string[]
}
type Asking = Pick<Judging, 'questions' | 'known' | 'keep' | 'instructions' | 'message' | 'words'>

async function askOwners(
  studio: Studio,
  title: string,
  names: string[],
  asking: (name: string) => Asking,
  asActor: AsActor,
  signal?: AbortSignal,
): Promise<OwnersFound> {
  const found = await Promise.all(
    names.map(async (name) => {
      const ask = asking(name)
      const look = (judge: Judge): ReturnType<typeof judgeOpen> => judgeOpen({ ...ask, own: { proposes: false }, judge, signal })
      let result: Awaited<ReturnType<typeof judgeOpen>> | undefined
      let said = ''
      if (ask.words === undefined && allSettled(ask.questions, ask.known)) result = await look(() => Promise.reject(new Error('nothing is to be judged')))
      else {
        let failed: unknown
        said = await asActor(name, title, async (self) => {
          try {
            result = await look(self)
          } catch (error) {
            failed = error
            throw error
          }
          return inOwnWords([told(result.open), told(result.left)], [], studio.text)
        })
        if (!result) throw failed
      }
      const say = (faults: string): string => faults && `${foundBy(name)}:\n${faults}`
      return { open: say(told(result.open)), left: say(told(result.left)), said: said && `${studio.text(`gen.looked.own${byKey(name)}`, { name })}\n${said}` }
    }),
  )
  const all = (key: 'open' | 'left' | 'said'): string[] => found.flatMap((f) => f[key] || [])
  return { open: all('open').join('\n'), left: all('left').join('\n'), said: all('said') }
}

const aboutIn = (root: string, plan: Plan, name: string): string => {
  if (name === THINGS) return [thingsWay(plan), registerText(root)].filter(Boolean).join('\n\n')
  const { assets } = readLibrary(loadRecords(root))
  return `You play ${assets.find((a) => a.name === name)?.label ?? name}\n\nYour way through the film:\n${wayOf(plan, name)}`
}

// The words of a clip, by everybody of the film in it and the one who has its places and things.
export const ownersOnWords = (
  root: string,
  studio: Studio,
  film: Plan,
  w: Words,
  names: string[],
  asActor: AsActor,
  signal?: AbortSignal,
): Promise<OwnersFound> => {
  const called = w.called ?? w.title
  return askOwners(
    studio,
    `${studio.text('review.stage.words')} · ${called}`,
    names,
    (name) => {
      const questions = asksOf({ name, of: 'words' }).map((text) => ({ key: hash('own', text, ...w.files), text }))
      const about = aboutIn(root, film, name)
      return {
        ...keptIn(root, `words-own-${hash(name, w.title, ...w.plan.scenes.map((s) => s.title))}`, 'words', called, name),
        questions,
        words: wordsIn(w.input),
        instructions: `${ownerJudge(name)}\n\n${WORDS_JUDGE}`,
        message: (asked) => [about, '', wordsText(w, asked, questions)].join('\n'),
      }
    },
    asActor,
    signal,
  )
}

// The whole film, by everybody who plays in it and the one who has its places, things and sounds.
export const ownersOnFilm = (
  root: string,
  studio: Studio,
  plan: Plan,
  scenes: FilmScene[],
  meant: string[],
  asActor: AsActor,
  signal?: AbortSignal,
  edited?: EditedFilm,
): Promise<OwnersFound> => {
  const library = readLibrary(loadRecords(root))
  const cast = [...new Set(plan.scenes.flatMap((s) => s.shots.flatMap((x) => x.acting.map((a) => a.name))))].filter((name) => isCharacter(library, name))
  const mark = edited
    ? hash(edited.mark)
    : filmMark(
        root,
        scenes.map((s) => s.file),
      )
  return askOwners(
    studio,
    studio.text('review.stage.film'),
    [THINGS, ...cast],
    (name) => {
      const questions = asksOf({ name, of: 'film' }).map((text, i) => ({ key: `${mark}-${i}`, text }))
      const about = aboutIn(root, plan, name)
      return {
        ...keptIn(root, `film-own-${hash(name, ...(edited ? ['edited'] : []))}`, 'film', edited?.title ?? '', name),
        questions,
        instructions: `${ownerJudge(name)}\n\nWhat you look at is the finished film, every scene of it, one after the other. Open every picture first, in order. What is heard was written down by somebody who listened.${BY_EAR} In "mend" say in which scene it is mended.`,
        message: (asked) =>
          [
            about,
            '',
            filmText(plan),
            '',
            ...filmScenes(scenes),
            ...(edited ? ['The film before it was edited:', ...edited.before] : []),
            saidOn(meant),
            '',
            judged(asked, questions),
          ].join('\n'),
      }
    },
    asActor,
    signal,
  )
}
