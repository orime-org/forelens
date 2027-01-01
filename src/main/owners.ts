import { DIRECTOR, THINGS } from '../shared/review.js'
import type { State } from '../shared/workspace/records.js'
import { pieceNames, type Piece } from '../shared/workspace/things.js'
import { OWN, ownJudge } from './own-look.js'
import { filmText, sceneText, type Plan } from './plan.js'

// Everything in a film belongs to somebody who follows it from the first scene to the last, and looks at it wherever it
// is seen or heard: the actors at the one they play, the audiovisual agent at the places, things and sounds. The director
// is the last to look, at whether the scene is told. None of them asks the user, and the director has the last word.

const THINGS_JUDGE = `You judge what is yours in a film: its places, its things, their light, and the ambience, effects and music. People are not yours: their actors look at them, and somebody else at how the whole of it is filmed. Somebody else wrote or staged most of what you are given. You are the only one who knows every chair and cup through all the scenes, so hold each against all of them: what it is made of, its colour, shape and size, where it stands, in whose hands it is, what state the story has left it in by now.

Go piece by piece and never by the whole: "the room looks the same" is no answer, and a room whose chair has changed looks the same to whoever has not compared the chair. Of each piece say what it is here, its colour by name, and what it is there. A chair, cabinet or wall of another colour, material or shape in the same room is severe: whoever watches takes it for another room. The base picture decides what is right, and the register says it in words; the colours of a white model only tell things apart and are never the right ones.

Give "noticed" and "mend" as the one who has the places and things, speaking to whoever has to mend it: name the piece, where it is seen, and what it has to be.`

const THINGS_ASKS = {
  look: [
    'The light of every scene can be made: its source is in that place or outside its windows, at that hour and in that weather, and what it does to the faces and the room is what such a source does.',
    'From scene to scene: in one place the light goes on as the hours pass, and what is different has a reason in the story; the hour, weather and season of one scene follow from the one before.',
    'What is heard: every place has a quiet of its own that can be told in a few words and is the same whenever the film comes back; music comes in, stays away and ends where it can, and never lies where a line or a small sound has to be heard.',
  ],
  way: [
    'The places: take each place, and everything that stands in it, through its scenes in order. Is each piece told so that it can be built once, in what it is made of, its colour, its size and where it stands? Where the same place looks or is furnished otherwise in a later scene, does the plan say what changed, and when?',
    'The things: take each thing that is handled through the film, from its first shot to its last. In whose hand or on what is it in every shot, which side of it is up, open or closed, full or empty, whole or broken? It never changes hands, place or state between two shots without that being told.',
    'The sizes: each thing fits what it goes into, lies on, covers, is held by or stands beside, and people can use it with the hands they have.',
    'The sounds: every sound that matters has something that makes it, there and then, and a place that is heard in several scenes is heard the same.',
  ],
  picture: [
    'Every piece that belongs on this picture, one by one: it is there, as often as the list has it, where the white model has it, and looks as its description says, in colour, material, shape and wear. Name each with its colour.',
    'What does not belong on it: no second one of anything, no piece nobody listed, no writing, no person.',
    'Sizes: each piece against the people who will use it and against what stands beside it, as in the white model; a seat is as high as a knee, a table as a hip, and what goes into or onto another thing fits it.',
    'Against the pictures in use that show the same place or the same thing: whatever is on both is the same on both, piece by piece.',
    'The light: it comes from where the plan has its source, and the shadows go the other way.',
  ],
  white: [
    'The place as it is in every other scene there: whatever the story has not changed stands where it stood, in the same size and number, and whatever it has changed is as the last scene left it.',
    'Doors, windows, lamps, drawers and whatever else opens, shines or runs: each is in the state the story has it in at that moment, shot by shot, and changes only where somebody or something changes it.',
    'Each thing that is handled: in whose hand, on what, and how turned it is, shot by shot, as the plan has it, and where the scene before left it as this one begins; its size fits the hand, and what it goes into or lies on.',
    'What a shot is there to show of a place or thing is to be seen in it: the clock that is read, the letter that is opened, the lamp that goes out, with nothing in front of it and near enough.',
  ],
  words: [
    'Every place and thing the words name, one by one: its colour, material and state are those of the register and of the plan for this scene, or nothing is said of them and its picture is named. A colour taken from the white model as if it were its own is severe.',
    'What the words have a thing do, and who holds it, is what the plan has: from where it lies as the clip begins to where it lies as it ends, and never in two places.',
    'What is heard: the ambience of this place as the register has it, in the same words as in its other scenes; each sound that matters with what makes it; and whether there is music, as the plan has it.',
    'The light: where it comes from, how warm and how bright, as the plan has it for this scene and the register for this place.',
  ],
  clip: [
    'The room, piece by piece against its base picture: walls, floor, ceiling, windows, doors, and every piece of furniture, each in its colour, material, shape and number, in every shot it is seen in.',
    'Beside every other finished scene in this place or with one of these things, piece by piece: lay them next to each other and say of each piece seen in both what colour and shape it has here and there. When two scenes differ, the one that goes against the base picture is wrong.',
    'Every thing that is handled: it is the same thing in every shot, by shape, colour and size, in the hand or place the plan has it in, in the state it is in by now; none turns up, doubles, vanishes or changes at a cut.',
    'Doors, lamps, windows, screens, flames, and the light: each in the state the story has it in, the light from where its source is, and the same over the cuts.',
    'What is heard besides the voices: the ambience of this place, as in its other scenes and without a break; each sound at the moment something is seen to make it; and music only where the plan has it.',
  ],
  film: [
    'Every place, from its first scene to its last: take them one after the other and compare each wall, window and piece of furniture by colour, material, shape and place. What is different has a reason the film shows.',
    'Every thing that is in more than one scene: the same one each time, by colour, shape, size and wear, and where and as the last scene left it.',
    'The light over the film: hour and weather go on from scene to scene, and every scene in one place belongs to the same building.',
    'The sound over the film: every place has its one ambience whenever the film comes back to it, nothing breaks off at a cut, music comes in, goes on and ends as the plan has it, and no effect is missing where something is seen that would be heard.',
  ],
}

const DIRECTOR_JUDGE = `You are the director of a film and look at a scene of it, once everybody else has: somebody who took no part in it, its actors, and the one who has its places and things. What they look for you leave to them: fingers, seams, colours and measures are not asked of you. Open every picture you are given first, in order; what is heard was written down for you by somebody who listened. You look at it as the one who knows why this scene is in the film, and say of every question what you see that makes you say so, never only that it is good. The user reads your answers.

Severe is a scene that does not tell what it is there for, tells the opposite, or leaves out something the user asked for. That it could be more beautiful is no fault.`

const DIRECTOR_ASKS = {
  white: [
    'Is the scene told? Going through its shots in order, somebody who has not read the script sees who wants what, what happens and what has changed by the end. Name the shot that tells each.',
    'Does it feel as it should? The distances, the heights, how long each shot stands and where the camera moves bring out what this scene is to make the viewer feel, and its strongest shot is where the story turns.',
    'How does it join the film? It begins where the scene before leaves the viewer, and ends so that the next one can begin; its first and last shot are not those of its neighbours over again.',
  ],
  clip: [
    'Is everything there that the script and the user ask of this scene, each line, each act, each thing they named? Go through it and say where in the clip each is.',
    'Is the scene told? Somebody who has read nothing sees who wants what, what happens, and what has changed by the end.',
    'Does it feel as it should? The playing, the pace, the light and the sound bring out what this scene is there for, and the moment the story turns on is the strongest in it.',
    'How does it join the film? It goes on from the end of the scene before, in story, feeling and hour, and leads into the next.',
  ],
}

const ACTOR_ASKS = {
  words: [
    'What the words have me do and say: everything my way through the film has me do in this clip, by me and by nobody else, in that order, and every line of mine word for word; nothing I would not do here.',
    'Who the words say I am: what is said of my looks, clothes and what I carry goes with my picture and the state I am in by now, and I cannot be taken for anybody else in the clip.',
    'What the words have me feel: the feeling I have here, as strong as it is meant, with its cause, and where it turns.',
  ],
  film: [
    'I am the same person from my first scene to my last: face, hair, build, held part by part from scene to scene, and my voice.',
    'What I wear and carry goes on from scene to scene, and changes only where the story changes it.',
    'What I go through: somebody who sees only the film understands what I want, what happens to me and why I am at the end as I am; each feeling comes out of the scene before.',
  ],
}

// What an owner looks at. `voice` is asked of an actor alone.
export type Asked = keyof typeof OWN | 'look' | 'words' | 'film'
export interface Owned {
  // The character, or THINGS or DIRECTOR.
  name: string
  // Who they are in the film and what they know of it.
  about: string
  of: Asked
  // What is asked of this one besides.
  also?: string[] | undefined
}
const asksBy = (name: string): Partial<Record<Asked, string[]>> =>
  name === THINGS ? THINGS_ASKS : name === DIRECTOR ? DIRECTOR_ASKS : { ...OWN, ...ACTOR_ASKS }
// Of something without a sound nothing is asked about what is heard.
export const asksOf = ({ name, of, also = [] }: Omit<Owned, 'about'>, sound = true): string[] => [
  ...(asksBy(name)[of] ?? []).filter((q) => sound || (q !== OWN.clip.at(-2) && q !== THINGS_ASKS.clip.at(-1))),
  ...also,
]
export const ownerJudge = (name: string): string => (name === THINGS ? THINGS_JUDGE : name === DIRECTOR ? DIRECTOR_JUDGE : ownJudge(name))
// Only an actor proposes: how the camera might serve them better.
export const proposes = (name: string): boolean => name !== THINGS && name !== DIRECTOR
// Who found something, in words for whoever has to mend it.
export const foundBy = (name: string): string =>
  name === THINGS
    ? 'The places, things and sounds, by the audiovisual agent'
    : name === DIRECTOR
      ? 'The scene as a whole, by the director'
      : `${name}, by the one who plays them`

interface Way {
  title: string
  place: string
  light: string
  music: string
  shots: { acting: { name: string }[] }[]
  states: State[]
  things: Piece[] | null
}
// The film as its director has it in mind while looking at one scene of it.
export const wholeFilm = (plan: Plan): string => [filmText(plan), 'The whole film, scene by scene:', ...plan.scenes.map(sceneText)].filter(Boolean).join('\n\n')
// The places and things through the film, scene by scene, for the one who has them.
export const thingsWay = (plan: { scenes: Way[] }): string => {
  const people = new Set(plan.scenes.flatMap((s) => s.shots.flatMap((x) => x.acting.map((a) => a.name))))
  return [
    'You have the places, things and sounds of this film. Their way through it:',
    ...plan.scenes.flatMap((s) => [
      `Scene "${s.title}"${s.place ? `, at ${s.place}` : ''}`,
      ...(s.light ? [`  light: ${s.light}`] : []),
      ...(s.music ? [`  music: ${s.music}`] : []),
      ...(s.things ? [`  there: ${pieceNames(s.things, false)}`] : []),
      ...s.states.flatMap((x) =>
        people.has(x.name) ? [] : [`  ${x.name} is "${x.state}"${x.shots ? ` in shot ${x.shots.join(', ')}` : ''}; changes: ${x.changes}; stays: ${x.stays}`],
      ),
    ]),
  ].join('\n')
}
