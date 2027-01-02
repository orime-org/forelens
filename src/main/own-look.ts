import type { Acting, State } from '../shared/workspace/records.js'

// Whoever plays somebody knows them through the whole film, which nobody else follows person by person. They look at
// themself in the plan, on their pictures, in their voice and in every sample, and the director has the last word.
export const ownJudge = (
  name: string,
): string => `You judge yourself: you are the actor who plays ${name} in a film, and look at yourself and at how the camera sees you: at nobody and nothing else, since others judge those. Somebody else wrote or made what you are given. You are the only one who knows ${name} from the first scene to the last, so hold everything against that whole way: who you are, what has just happened to you, what you wear and carry by now, what you want, what you feel and where you are heading.

When the camera keeps out of sight what a shot is there for, your face as your feeling turns, the hand the story hangs on, or takes you for the opposite of what you are at that moment and nobody gives a reason, that is severe: no later step can show what the camera does not see. When it is only harder to see than it could be, it is major.

Look at yourself as a director would, part by part, and not at whether you like how you look. "That is me" is no answer: say of each part what it is there and what it should be. Others play parts too; what you leave out, nobody finds.

Give "noticed" and "mend" in your own voice, as ${name}'s actor speaking to the director: "I", never "the character".`
interface Way {
  title: string
  place: string
  script: string
  shots: { acting: Omit<Acting, 'shot'>[] }[]
  states: State[]
}
// What they handle in a scene is told with the state it is in there: whoever catches a book has to know whether it is open.
export function wayOf(plan: { scenes: Way[] }, name: string): string {
  return plan.scenes
    .flatMap((s) => {
      const shots = s.shots.flatMap((x, i) =>
        x.acting.flatMap((a) => (a.name === name ? [`  shot ${i + 1}: you do: ${a.does || '(nothing said)'} | you feel: ${a.feels || '(nothing said)'}`] : [])),
      )
      const said = s.script
        .split('\n')
        .flatMap((l, i, all) => (l.startsWith('  "') && all[i - 1]?.replace(/[(（].*$/, '').trim() === name ? [`  you say: ${l.trim()}`] : []))
      const states = s.states.flatMap((x) =>
        x.name === name || s.shots.some((shot) => shot.acting.some((a) => a.name === name && a.does.includes(x.name)))
          ? [
              `  ${x.name === name ? 'you are' : `the ${x.name} you handle is`} "${x.state}"${x.shots ? ` in shot ${x.shots.join(', ')}` : ''}; changes: ${x.changes}; stays: ${x.stays}`,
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
  'How you are seen: take every shot you are in, and read where its camera stands to you, how near, how high, from which side and how it moves. Two things. Does it show what you play there: your face where your feeling turns, your hand where what it does counts, your whole body where you come, go or fall? And does it take you for what you are at that moment: whoever is beaten is not looked up to like a winner, whoever is alone has room round them, and a turn in you is not seen from so far off that nobody notices? It does not hold when what you play there cannot be seen from it, or when it says the opposite of what you are going through and no word of the plan says why. Another place that would show more of you, though this one shows enough, is no fault but a proposal.',
  'Who you are: everything you do and say is what this one person, of this age, trade and temper, would do and say here, and not what anybody would; you learn nothing before you can know it.',
]
const OWN_WHITE = [
  'Where the camera has me, shot by shot, as the shot begins, in its middle and as it ends: what I play there is in the picture and turned to the camera, my face where my feeling turns, my hand and what it does where that counts, my whole body where I come, go or fall, with nobody and nothing in front of it; and from how near, how high and from which side it stands, I look as strong or small, as near or alone, as the plan means me to be at that moment. Another place that would show more of me, though this one shows enough, is no fault but a proposal.',
  'How the camera goes with me, shot by shot: where it moves, it moves with what I do or feel, comes near as something closes in on me and not while nothing happens, keeps me in the picture as I walk, and is where it has to be by the time I do what the shot is there for; where it stands still, I do not walk out of what it sees before I am through. A camera that stands still is no fault by itself: where a move would say more of me, propose it.',
]
const OWN_PICTURE = [
  'My face, each part by itself and in every view: its shape, eyes, brows, nose, mouth, ears, skin, marks, how old I look; the same in all views, and as my description and my base picture have it.',
  'My hair and my build: cut, length, parting, texture, colour, how it is tied; how tall, how broad, how I hold myself.',
  'What I wear and carry, piece by piece from head to foot, on each side of me: cut, colour, material, how worn, which hand or shoulder, what lies on it; as my description and the state I am in here have it, with nothing more and nothing missing.',
  'Whether I can play the film like this: somebody who sees only this takes me for who I am, my age, trade, means and temper; and with what I have on I can do what my scenes ask of me.',
  'Nothing but me: no room, furniture, window, lamp, no other person, no second me that is not one of the views asked for, no writing.',
]
const OWN_VOICE = [
  'How I sound: my age, how deep, clear, rough or soft; it fits the face and body on my picture, and nobody else in the film could be taken for me.',
  'How I speak: my temper, where I come from, how fast; I can say every line I have in the film with this voice.',
  'Nothing but my voice: one person alone, no music, no room, no noise.',
]
const OWN_CLIP = [
  'It is me in every shot, near and far: face, hair, build, held part by part against my picture; there is one of me, and nobody else has my face or clothes.',
  'What I wear and carry, piece by piece, shot by shot: as I came out of the scene before, and changed only where my way through the film says so.',
  'What I do, shot by shot: each thing my way through the film has me do here, from its beginning to its end, done as this body would do it, and nothing I would not do. Which hand, which side and in which order count where the story, what I hold or the next shot needs them so; anywhere else my own way of doing it is as good.',
  'What I feel, shot by shot: whether somebody who has read nothing sees that feeling in me, as strong as it is meant, coming out of what has just happened, and changing where it should.',
  'How I am seen, shot by shot: the camera shows what I play there, my face where my feeling turns and my hand where what it does counts, with nothing in front of them; and from where it stands I look as strong or small, as near or alone, as the plan means me to be at that moment.',
  'What I say: every line of mine is there, word for word, with my voice and as somebody speaks who feels that; my mouth moves with it and stays still while others speak.',
  'How I come in and leave: my place, body, hands and feeling go on from the end of the scene before this one, and lead to how the next one finds me.',
]

// What an actor is asked about themself, by what they look at.
export const OWN = { way: OWN_WAY, white: OWN_WHITE, picture: OWN_PICTURE, voice: OWN_VOICE, clip: OWN_CLIP }
