// The shots ForeLens knows by name. `words` is what an agent reads: when to use the shot and how it is made. One with
// `place` is a place for the camera, which engine/shot-cameras.ts works out round the people of a scene; the others are
// light, playing, joins and time, which the director writes into the shots. Names and one line for the user are in
// locales/<code>.json, as `shot.<id>` and `shot.<id>.about`; the example pictures are assets/shots/<id>.jpg, drawn by
// scripts/draw-shots.mjs.
import type { ShotSizeId } from './vendor/blockout/camera.js'

export const SHOT_GROUPS = ['size', 'relation', 'move', 'detail', 'staging', 'feeling', 'suspense', 'action', 'light', 'join', 'time'] as const
export type ShotGroup = (typeof SHOT_GROUPS)[number]

// Where the camera stands to somebody: how much of them fills the picture, the lens in millimetres, how far round them
// from the way they face (0 their face, 90 their side, 180 their back) and how far above their eyes, in degrees.
export interface Stance {
  size: ShotSizeId
  lens: number
  round: number
  up: number
}
export type Placing =
  // `to`: what it has become by the end of the shot; `follow`: the camera goes along with them; `quick`: the change
  // takes a third of a second in the middle of the shot; `shaky`: carried by hand; `at`: the part of them looked at.
  | { of: 'person'; from: Stance; to?: Partial<Stance>; follow?: true; quick?: true; shaky?: true; at?: 'hand' | 'feet' }
  | { of: 'shoulder' | 'eyes' | 'profile' | 'whip' }
  | { of: 'thing' }
  | { of: 'set' }
  | { of: 'corner' }

export interface LibraryShot {
  id: string
  group: ShotGroup
  words: string
  place?: Placing
}

const person = (size: ShotSizeId, lens: number, round: number, up: number, more: Omit<Extract<Placing, { of: 'person' }>, 'of' | 'from'> = {}): Placing => ({ of: 'person', from: { size, lens, round, up }, ...more })

export const SHOT_LIBRARY: LibraryShot[] = [
  { id: 'extreme-wide', group: 'size', place: person('EWS', 24, 25, 8), words: 'Somebody tiny in their surroundings. For where they are and what they are up against: alone, lost, free. Needs time to be read.' },
  { id: 'full', group: 'size', place: person('FS', 35, 25, 0), words: 'Head to feet. For how somebody stands, walks and is dressed, and for actions of the whole body.' },
  { id: 'medium', group: 'size', place: person('MS', 40, 30, 0), words: 'From the waist up. Hands and face at once: the working distance for talk and for things done with the hands.' },
  { id: 'close', group: 'size', place: person('CU', 65, 25, 0), words: 'The face, at the height of the eyes. For what is going on in somebody. Keep it for when it counts.' },
  { id: 'eyes', group: 'size', place: person('ECU', 100, 12, 0), words: 'Only the eyes, or one of them. For a thought that changes: what was one feeling becomes another without a word. Once in a scene.' },
  { id: 'high-angle', group: 'size', place: person('FS', 28, 25, 40), words: 'From above, looking down on somebody. Small, watched, beaten, or the ground they cross. Works when the shots beside it are level.' },
  { id: 'low-angle', group: 'size', place: person('MS', 28, 25, -28), words: 'From below, looking up. Strong, threatening or proud, with the sky or the ceiling behind.' },
  { id: 'ultra-wide', group: 'size', place: person('FS', 14, 15, -18), words: 'Very short lens from close by: what is near grows huge, the space tears open behind it. For force, unease or a grand place.' },
  { id: 'long-lens', group: 'size', place: person('MS', 135, 15, 0), words: 'Very long lens from far away: near and far are pressed together. For somebody stuck in a crowd, or watched from a distance.' },

  { id: 'over-shoulder', group: 'relation', place: { of: 'shoulder' }, words: 'Past the shoulder of one, on the face of the other. Who talks to whom, and how near they are. The answering shot comes from the same side of the line between them.' },
  { id: 'point-of-view', group: 'relation', place: { of: 'eyes' }, words: 'What somebody sees, from where their eyes are. Show them looking first, or right after, so it is known whose eyes they are.' },
  { id: 'face-to-face', group: 'relation', place: { of: 'profile' }, words: 'Two people from the side, facing each other, still. The space between them is the subject: love, a stand-off, something unsaid. Hold it.' },
  { id: 'from-behind', group: 'relation', place: person('WS', 35, 180, 6), words: 'Somebody from behind, small before what lies ahead of them. Being alone, leaving, deciding; the audience fills in the face.' },
  { id: 'establishing', group: 'relation', place: { of: 'set' }, words: 'The whole place at once, from high up, before anybody matters. Where and when we are. Once at the beginning, again when it has changed.' },

  { id: 'push-in', group: 'move', place: person('MS', 40, 25, 0, { to: { size: 'CU' } }), words: 'Slowly nearer to somebody who is still. Something is dawning on them. Start on a picture that says little and end on the one that says it.' },
  { id: 'pull-out', group: 'move', place: person('CU', 35, 20, 0, { to: { size: 'WS', up: 12 } }), words: 'Slowly away from somebody until the place around them shows. Being left alone, or the truth about where they are.' },
  { id: 'side-tracking', group: 'move', place: person('FS', 40, 90, 0, { follow: true }), words: 'Beside somebody who walks or runs, at their speed. They stay in place in the picture and the world goes by.' },
  { id: 'following', group: 'move', place: person('MS', 28, 165, 8, { follow: true }), words: 'Behind somebody, through doors and passages, into what they are about to find.' },
  { id: 'orbit', group: 'move', place: person('MS', 35, -60, 5, { to: { round: 60 } }), words: 'Round somebody who stands still. A moment that turns everything: a decision, a kiss, being surrounded. Frozen movement with the camera going round it is the same shot.' },
  { id: 'crane', group: 'move', place: person('FS', 28, 20, -5, { to: { size: 'WS', up: 50 } }), words: 'Up from the ground until the place lies below, or down from there to one person. For the size of a place, or the end of a chapter.' },
  { id: 'whip-pan', group: 'move', place: { of: 'whip' }, words: 'The camera is thrown round from one to the other, everything smeared between. A sudden surprise, comedy, a fight. Also hides a cut.' },
  { id: 'handheld', group: 'move', place: person('MS', 32, 25, 0, { follow: true, shaky: true }), words: 'Carried by hand, never quite still. Flight, panic, being there. The shake has the size of a breath, not of an earthquake.' },
  { id: 'dolly-zoom', group: 'move', place: person('MCU', 85, 10, 0, { to: { lens: 20 } }), words: 'The person keeps their size while the room behind them runs away: the camera goes in as the lens gets wider. For the one moment that pulls the ground from under them.' },
  { id: 'crash-zoom', group: 'move', place: person('MS', 24, 12, 0, { to: { lens: 24, size: 'CU' }, quick: true }), words: 'The picture jumps onto a face or a thing in a third of a second. Shock, danger, a joke.' },
  { id: 'one-take', group: 'move', words: 'The whole scene in a single moving shot. People and camera are staged together, and something new comes into the picture every few seconds. Write each place the camera passes and what is seen from it; give the camera moves for all of them.' },

  { id: 'hand-detail', group: 'detail', place: person('ECU', 85, 40, 15, { at: 'hand' }), words: 'A hand alone: a fist that closes, fingers on a cup, something let go. Shows what the face hides.' },
  { id: 'thing-detail', group: 'detail', place: { of: 'thing' }, words: 'One thing large enough to be read: a letter, a key, a ring, a lamp, food, a weapon, a clue. Only what the story turns on, and long enough to read it.' },
  { id: 'feet-detail', group: 'detail', place: person('CU', 50, 60, 0, { at: 'feet' }), words: 'Feet and the ground: steps that stop, run, hesitate; snow, mud, broken glass. Somebody is coming before we know who.' },
  { id: 'tear', group: 'detail', words: 'So close that one tear is an event. The face keeps still while it runs; say which eye, how far it gets, and what the breath does.' },
  { id: 'water-detail', group: 'detail', words: 'Rain on a palm, breath on a pane, blood in water. Something wet and moving, close and against the light, carries the feeling. Say where the drops come from and where they run to.' },

  { id: 'through-frame', group: 'staging', words: 'Somebody seen through a doorway, branches, a window or past a dark edge close to the camera. Put a real thing of the set within a metre of the camera so that it takes up to a third of the picture.' },
  { id: 'layers', group: 'staging', words: 'People near, further off and far, each doing something that matters to the others. Say who is in which layer, how large, and who looks at whom.' },
  { id: 'leading-lines', group: 'staging', words: 'A path, a corridor, rows of lamps that all run to one person. Stand in the middle of the way, level, with the person where the lines meet.' },
  { id: 'big-and-small', group: 'staging', words: 'Somebody very small beside something very large: a gate, a wall, another person close to the camera. Pressure or loneliness without a word.' },
  { id: 'above-below', group: 'staging', words: 'One stands higher than the other: on stairs, a balcony, a horse, or simply over somebody who sits. Who has the power shows; let them change places when it changes.' },
  { id: 'circle', group: 'staging', words: 'People in a ring round one. A ritual, a trial, being surrounded. From above it is a pattern, from inside it is a threat.' },
  { id: 'crowd', group: 'staging', words: 'One among many: everybody goes one way and they go the other, or all turn to look at them. Give the crowd one thing they all do.' },
  { id: 'mirror', group: 'staging', words: 'Somebody and their reflection, both in the picture. Two sides of one person, or a lie. Say what the mirror shows and what only it shows, since a mirror turns left and right round.' },
  { id: 'touching-the-place', group: 'staging', words: 'Somebody does something with the place itself: a hand through water, a window wiped clear, snow brushed off a bench. It makes the place real and gives them something to play.' },
  { id: 'near-and-far-sharp', group: 'staging', words: 'A face close by at one side and something far away at the other, both sharp. Two things that belong together and do not know it yet.' },
  { id: 'split-screen', group: 'staging', words: 'Two or more places side by side in one picture. A telephone call, a race, two lives. Each part is a shot of its own, put together with render_shot.' },

  { id: 'late-reaction', group: 'feeling', words: 'It has happened, and the face needs a moment to know it. Hold on them for a second in which nothing moves, then the change, small.' },
  { id: 'focus-shift', group: 'feeling', words: 'What is near goes soft and what is behind it becomes sharp, or the other way round. We now see what somebody has not noticed, or has. Say from whom to what, and when.' },
  { id: 'memory-pieces', group: 'feeling', words: 'Short broken pictures of before: a hand, a light, a voice, never the whole. Another light and colour than the present, all of them alike. Goes in on a face or a thing and comes back to it.' },
  { id: 'look-back', group: 'feeling', words: 'Somebody turns round to something behind them, and we stay on their face before we are shown it. Say over which shoulder and how fast.' },

  { id: 'through-a-gap', group: 'suspense', words: 'Seen through a door left ajar, a keyhole, between boards: most of the picture is dark. Somebody watches who should not. Put the camera right behind the gap.' },
  { id: 'out-of-the-dark', group: 'suspense', words: 'A dark picture in which a shape slowly comes clear. First an edge, then that it is somebody, then who. Say in which order and what the light comes from.' },
  { id: 'empty-room', group: 'suspense', words: 'A place without anybody, held a little too long, in which one thing changes: a door, a curtain, a chair that stood elsewhere before.' },
  { id: 'behind-them', group: 'suspense', words: 'Somebody near and unaware; behind them, small and soft, somebody else is suddenly there. The audience knows first. No sound tells it.' },
  { id: 'corner-camera', group: 'suspense', place: { of: 'corner' }, words: 'From up in a corner, wide and cold, like a surveillance camera. Nobody is with them, yet they are watched. The camera never moves.' },
  { id: 'long-corridor', group: 'suspense', place: person('EWS', 20, 0, 0), words: 'Somebody small and in the middle at the far end of a space that runs away from us. Whatever comes has a long way to come.' },
  { id: 'reveal-turn', group: 'suspense', words: 'First the frightened face, then the cut round to what it sees. What it sees is not what the sounds have led us to expect.' },

  { id: 'low-charge', group: 'action', place: person('FS', 20, 12, -12, { follow: true }), words: 'Close to the ground before somebody who runs at us. Speed comes from the ground rushing by.' },
  { id: 'clash', group: 'action', words: 'The instant two things meet: blades, fists, cars. A few frames of near stillness on the hit, then everything flies on. Say what gives way.' },
  { id: 'wind-up', group: 'action', words: 'Before the blow: breath, a foot that finds hold, a hand that tightens. The longer it is held, the harder the blow lands.' },
  { id: 'shock-wave', group: 'action', words: 'Force that runs outward from one point: dust, water, cloth and people move one after the other, the nearest first. Wide enough to see it travel.' },
  { id: 'counter', group: 'action', words: 'Three or four very short shots: the eyes, the hand, the hit, the other one falling. Each shows one thing. Together under two seconds.' },
  { id: 'thrown-far', group: 'action', words: 'After a close hit the cut goes wide, and somebody flies through the whole picture. The distance shows the force. Say where they land and what breaks.' },
  { id: 'after-the-fight', group: 'action', words: 'Everything has stopped; dust sinks, somebody breathes. Slow, wide, nearly without sound. As long as it takes to understand what it has cost.' },

  { id: 'against-the-light', group: 'light', words: 'A strong light behind somebody: a dark shape with a bright edge. An entrance, a farewell, somebody we shall not see clearly. Put the light into the scene behind them.' },
  { id: 'half-in-shadow', group: 'light', words: 'One half of the face lit from the side, the other dark. Something is hidden, or being fought out. Say from which side.' },
  { id: 'neon-rain', group: 'light', words: 'Night, wet ground, coloured signs: blue and violet from two sides, every light twice. A big city that does not care.' },
  { id: 'golden-hour', group: 'light', words: 'Low warm sun, long shadows, hair lit from behind. Happiness that will not last, a memory.' },
  { id: 'moonlight', group: 'light', words: 'Cold and bluish from high up, edges only, deep shadows. Alone and quiet.' },
  { id: 'candle', group: 'light', words: 'A small warm flame close to a face, moving; all else is dark. Secrets, closeness, a plan. The light flickers with the air and with who passes.' },
  { id: 'fog', group: 'light', words: 'Shapes that come out of the mist and go back into it. Each layer paler than the one before it. What is far is guessed at.' },
  { id: 'lightning', group: 'light', words: 'Dark, and for an instant everything stands there white. What it shows was there all the time. Two flashes are better than one: the second shows it closer.' },
  { id: 'light-shafts', group: 'light', words: 'Beams through a window, leaves or dust. Something holy, or simply morning. They need dark around them and something in the air.' },
  { id: 'light-turns', group: 'light', words: 'The light changes within the shot, from warm to cold or the other way, because something real changes it: a lamp goes out, a cloud, a door. It turns when the feeling does.' },
  { id: 'daylight', group: 'light', words: 'Only the light that is there: window, sky, shade. Honest and near. No light without a source.' },
  { id: 'light-flare', group: 'light', words: 'Light that falls into the lens: spots, a veil, a bright edge that wanders. A dream, the first day of summer. Sparingly.' },

  { id: 'match-action', group: 'join', words: 'A movement begins in one shot and goes on in the next. The cut disappears. Same hand, same direction, same speed, and cut in the middle of the movement.' },
  { id: 'match-shape', group: 'join', words: 'A shape in one picture becomes a like one in the next, at the same place and size: moon and lamp, eye and wheel. Says that the two belong together.' },
  { id: 'passing-cover', group: 'join', words: 'Something passes close before the camera and fills the picture; when it has gone we are elsewhere. A pillar, a coat, a train.' },
  { id: 'white-flash', group: 'join', words: 'The picture burns out to white and the next comes out of it. A memory, a blow, waking up.' },
  { id: 'black-hold', group: 'join', words: 'Black for a second or two, perhaps with a sound. Something has been taken away; the audience waits.' },
  { id: 'sound-first', group: 'join', words: 'The sound of the next scene is heard while we still see this one. It pulls us over.' },
  { id: 'sound-stays', group: 'join', words: 'The sound of this scene goes on over the pictures of the next. What was said is not over.' },
  { id: 'dissolve', group: 'join', words: 'One picture melts into the next. Time passes, or one thing is in the thoughts of the other. As long as the time that has passed feels.' },
  { id: 'hard-contrast', group: 'join', words: 'From quiet straight into noise, from dark into bright, from close into wide. The cut itself is the blow. Nothing prepares it.' },
  { id: 'fade', group: 'join', words: 'Slowly out of black at the beginning, slowly into black at the end. A chapter opens or closes. Not between two shots of one scene.' },
  { id: 'turned-direction', group: 'join', words: 'Somebody goes to the right, and in the next shot to the left. They have turned back, or are lost. Only on purpose: otherwise it is a mistake.' },

  { id: 'slow-motion', group: 'time', words: 'Hair, cloth, drops, somebody in the air, slower than they are. What lasts an instant is given its weight. Say from where to where it is slow.' },
  { id: 'speed-change', group: 'time', words: 'Fast, then suddenly slow on the hit, then fast again, within one shot. Say at which instant it changes.' },
  { id: 'time-lapse', group: 'time', words: 'Hours in seconds: clouds race, shadows wander, lamps go on. The camera stands still, and so does one thing in the picture.' },
  { id: 'smeared', group: 'time', words: 'Movement leaves streaks of light and colour while something stands still and sharp. Speed, drunkenness, a crowd that flows round somebody.' },
  { id: 'montage', group: 'time', words: 'Many short pictures, each a step: learning, travelling, falling in love. One thing changes from each to the next, and music holds them together.' },
  { id: 'time-jump', group: 'time', words: 'The same place or thing, later: the cup is empty, the tree bare, the child grown. Same camera, so that only time has moved.' },
  { id: 'flash-forward', group: 'time', words: 'For an instant we see what will come, not understood yet. It has to come back later, exactly like this.' },
]
