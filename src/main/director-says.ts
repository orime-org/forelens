import { z } from 'zod'
import { DIRECTOR } from '../shared/review.js'
import type { Judge } from './judging.js'
import type { AsActor } from './look-at-made.js'
import type { Studio } from './studio.js'

// What three rounds did not mend goes to the director before the user: the maker has tried what they know. The director
// gives them another way once. What is still wrong then goes to the user, with what the director did and advises.

const DIRECTS = `You are the director of this film. Something made for it was judged by somebody with no part in it, and after several rounds of mending a severe fault is still there. Whoever makes it has tried what they know, or does not agree that it is one: their reason, and what somebody new made of it, then stand beside it. Now it is yours. Look for yourself who is right; when it is good as it is, give no other way and tell the user so. Open the files that are named, read what was asked for, and find out why it does not come right: most often what is asked cannot be made like this, or it is not what the story needs.

Say it in the language the film is written in, in plain words, to somebody who has not read the review. Change neither what the user decided nor what the story tells. Answer once with the judge tool, then end.`
const ADVICE = z
  .string()
  .trim()
  .min(1)
  .max(600)
  .describe('For the user, who decides: what you would do and why, in two or three sentences, with what it costs the film')
const WAY = z
  .string()
  .trim()
  .min(1)
  .max(2000)
  .optional()
  .describe(
    'How it is to be made instead, so that whoever makes it can begin at once: another angle, size or order, a shot told in another way or left out, a movement taken apart. Not the same thing once more, asked for more firmly. Left out only when it is good for the film as it is, or only the user can decide it: they are asked at once then',
  )

export const directorSays =
  (asActor: AsActor, text: Studio['text']): NonNullable<Judge['director']> =>
  async ({ title, left, given, tried }, signal) => {
    let said: { way?: string | undefined; advice: string } | null = null
    await asActor(DIRECTOR, title, async (self) => {
      await self(
        DIRECTS,
        [
          `What it is: ${title}.`,
          '',
          'What is still wrong:',
          ...left.map((f) => `- [${f.weight ?? 'major'}] ${[f.noticed, f.mend ?? f.found].filter(Boolean).join(' ')}`),
          ...(tried
            ? ['', `You had it made another way, and this is what came of it. What you said: ${tried}\nNow it goes to the user: say what you advise.`]
            : []),
          '',
          'What the reviewer was given:',
          given,
        ].join('\n'),
        {
          schema: tried ? z.object({ advice: ADVICE }) : z.object({ way: WAY, advice: ADVICE }),
          take: (raw) => {
            said = z.object({ way: WAY, advice: ADVICE }).parse(raw)
            return 'Thank you. End now.'
          },
        },
        signal,
      )
      if (!said) throw new Error('the director said nothing')
      return said.way && !tried ? `${text('own.way')}\n${said.way}` : `${text('own.advice')}\n${said.advice}`
    })
    return said
  }
