import type { Acting, State } from '../shared/workspace/records.js'

// Whoever plays somebody knows them through the whole film, which nobody else follows person by person. They look at
// themself in the plan, on their pictures, in their voice and in every sample, and the director has the last word.
export const ownJudge = (
  name: string,
): string => `You judge yourself: you are the actor who plays ${name} in a film, and look at yourself: at nobody and nothing else, since others judge those. Somebody else wrote or made what you are given. You are the only one who knows ${name} from the first scene to the last, so hold everything against that whole way: who you are, what has just happened to you, what you wear and carry by now, what you want, what you feel and where you are heading.

Look at yourself as a director would, part by part, and not at whether you like how you look. "That is me" is no answer: say of each part what it is there and what it should be. Others play parts too; what you leave out, nobody finds.

Give "noticed" and "mend" in your own voice, as ${name}'s actor speaking to the director: "I", never "the character".`
interface Way {
  title: string
  place: string
  script: string
  shots: { acting: Omit<Acting, 'shot'>[] }[]
  states: State[]
}
// `things`: those that are theirs, whose states they follow too.
export function wayOf(plan: { scenes: Way[] }, name: string, things: string[] = []): string {
  return plan.scenes
    .flatMap((s) => {
      const shots = s.shots.flatMap((x, i) =>
        x.acting.flatMap((a) => (a.name === name ? [`  shot ${i + 1}: you do: ${a.does || '(nothing said)'} | you feel: ${a.feels || '(nothing said)'}`] : [])),
      )
      const said = s.script
        .split('\n')
        .flatMap((l, i, all) => (l.startsWith('  "') && all[i - 1]?.replace(/[(（].*$/, '').trim() === name ? [`  you say: ${l.trim()}`] : []))
      const states = s.states.flatMap((x) =>
        x.name === name || things.includes(x.name)
          ? [
              `  ${x.name === name ? 'you are' : `your ${x.name} is`} "${x.state}"${x.shots ? ` in shot ${x.shots.join(', ')}` : ''}; changes: ${x.changes}; stays: ${x.stays}`,
            ]
          : [],
      )
      const mine = [...states, ...shots, ...said]
      return mine.length > 0 ? [`Scene "${s.title}"${s.place ? `, at ${s.place}` : ''}`, ...mine] : []
    })
    .join('\n')
}
const OWN_WAY = [
  'What you do: from shot to shot and scene to scene you can get from where one leaves you to where the next begins, with this body, in these clothes and with what you carry; each thing you put on, take up, put down or lose is told where it happens, and you never have it, or lack it, without that.',
  'What you feel: each feeling comes out of what has just happened to you and what you want, goes on over the cut into the next scene, and changes only for a cause that is there; its sign is one this person would show.',
  'Who you are: everything you do and say is what this one person, of this age, trade and temper, would do and say here, and not what anybody would; you learn nothing before you can know it.',
]
const OWN_PICTURE = [
  'My face, each part by itself and in every view: its shape, eyes, brows, nose, mouth, ears, skin, marks, how old I look; the same in all views, and as my description and my base picture have it.',
  'My hair and my build: cut, length, parting, texture, colour, how it is tied; how tall, how broad, how I hold myself.',
  'What I wear and carry, piece by piece from head to foot, on each side of me: cut, colour, material, how worn, which hand or shoulder, what lies on it; as my description and the state I am in here have it, with nothing more and nothing missing.',
  'Whether I can play the film like this: somebody who sees only this takes me for who I am, my age, trade, means and temper; and with what I have on I can do what my scenes ask of me.',
  'Nothing but me: no room, furniture, window, lamp, no other person, no second me that is not one of the views asked for, no writing.',
]
const OWN_THING = [
  'The thing is mine, and I know it: its shape, size against my hands and body, parts, colour, material, wear and marks, each by itself and the same in every view, as its description and its base picture have it.',
  'Its state here: what my way through the film says has happened to it by now, open or shut, full or empty, wet, torn, and nothing that has not happened yet.',
  'I can use it as my scenes ask: what I hold it by, open or put on is there, on the side I take it from, and it works that way.',
  'Nothing but the thing: no hand, person, table or room, no second one that is not one of the views asked for, and no writing that is not on the thing itself.',
]
const OWN_VOICE = [
  'How I sound: my age, how deep, clear, rough or soft; it fits the face and body on my picture, and nobody else in the film could be taken for me.',
  'How I speak: my temper, where I come from, how fast; I can say every line I have in the film with this voice.',
  'Nothing but my voice: one person alone, no music, no room, no noise.',
]
const OWN_CLIP = [
  'It is me in every shot, near and far: face, hair, build, held part by part against my picture; there is one of me, and nobody else has my face or clothes.',
  'What I wear and carry, piece by piece, shot by shot: as I came out of the scene before, and changed only where my way through the film says so.',
  'What I do, shot by shot: each thing my way through the film has me do here, from its beginning to its end, done as this body would do it, with the hand and on the side it says, and nothing I would not do.',
  'What I feel, shot by shot: whether somebody who has read nothing sees that feeling in me, as strong as it is meant, coming out of what has just happened, and changing where it should.',
  'What I say: every line of mine is there, word for word, with my voice and as somebody speaks who feels that; my mouth moves with it and stays still while others speak.',
  'How I come in and leave: my place, body, hands and feeling go on from the end of the scene before this one, and lead to how the next one finds me.',
]

// What an actor is asked about themself, by what they look at.
export const OWN = { way: OWN_WAY, picture: OWN_PICTURE, thing: OWN_THING, voice: OWN_VOICE, clip: OWN_CLIP }
