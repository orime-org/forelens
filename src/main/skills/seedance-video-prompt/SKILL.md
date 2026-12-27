---
name: seedance-video-prompt
description: How to write the prompt and fill in the input for a Seedance 2.5 video in ForeLens, from a scene's plan, its white-model video and its reference pictures. Use it every time before you call generate with a Seedance model.
---

# Writing a Seedance 2.5 prompt

One sentence to hold on to: the white-model video decides how it is shot, the pictures decide what things look like, and the words decide what is performed.

## What to tell in full and what to leave

Ask of everything you write: does it change where a body or a thing is, what touches or holds what, or what is seen from the camera?

| | How much | Why |
|---|---|---|
| **It does: space and physics.** Who and what is where, on which side, nearer or farther than what; every way walked, turned and reached; which hand on which part of what, on which side of it; what holds each thing and what moves it | All of it, so that it can be read in one way only | The model cannot know it, and a guess is a mistake everybody sees: a chair on the other side after a cut, a hand through a door |
| **It does not: playing on the spot.** Face, breath, small movements of a body that stays where it is, the tone of a line | The feeling, how strong it is, and the one sign that gives it away at the moment that matters. A sentence or less for each person and stretch | The model plays people well when it knows what they feel. A list of what brow, eyes, mouth, shoulders and fingers do each second comes out stiff, and takes the room of what it cannot know |

The camera and the cuts are the white model's: a few words where they help. In a clip made without a white model nothing settles them, nor the space, so what matters of both is told in words, in full, and what does not matter is the model's.

## The model

| Job | Model |
|---|---|
| A scene or a shot from the white-model video and reference pictures | `seedance-2.5-text-to-video`; in spite of its name it takes `images` (30), `videos` (10) and `audios` (10) |
| The full size of a clip, when the user asked for it larger | `seedance-2.5-draft-final` with `draft`, the file of that clip |

Read its parameters with list_models and its `model` argument before you fill in the input. For every scene:

- `aspect_ratio`: the film's picture shape. `duration`: a whole number of seconds from 4 to 30, as long as the white-model video.
- All reference videos together last at most 30 seconds, each at least 2. A longer scene is made in as few stretches as it allows, cut where the final cut cuts: record each with `from` and `to`, a little longer at the join (the ways-to-generate skill, "One clip for a scene").
- Every clip is a 480p sample: ForeLens sets `draft` and `resolution` by itself.
- `generate_audio` stays on: dialogue, the sounds of the scene and its music come with the picture. `audios` hold the voice in use of everyone who speaks in the clip, each at least 2 seconds and all together at most 30 (the voices-and-sound skill).

## What to collect

1. The film's style and the scene's light, from your instructions, word for word.
2. The scene's script: actions and lines; and what each character does and feels in each shot, under `acting` of the scene in `.forelens/records.json`.
3. The white-model video of the final cut (record_video). Its answer says which colour each person and thing is.
4. The voice in use of each character who has a line in this clip.
5. The base picture of each person, each thing that matters and the place seen in this clip, or that of the state the plan has them in here (`library` says which); both, when it changes within the clip. A further view of the place can go beside it; one drawn from the base picture over the set as it is now takes its place where furniture has been moved since. Leave out what is not seen. For each one in a state the prompt says what is different from the base picture, where and how much, in the words of the plan, and from which second on when it changes: "the table of {{ref:images:3}} lies on its side from 4 s on, its top towards the door". Up to 5 people hold best; past 8 likenesses start to slip.

The order in the input is the number in the prompt: the first of `images` is `{{ref:images:1}}`, the first of `videos` is `{{ref:videos:1}}`, the first of `audios` is `{{ref:audios:1}}`. ForeLens turns down an input with a file the prompt does not name.

## The prompt, in this order

Write it in the user's language when that is Chinese or English, otherwise in English. Lines of dialogue stay in the language they are spoken in.

1. **What each file is for.** One line a file. For the white model: "Refer to {{ref:videos:1}} only for the camera, the cuts, the positions, the paths and the timing", and to none of its grey look. Then map every colour to its picture: "the red pillar in {{ref:videos:1}} is Wang in {{ref:images:1}}". A pillar is a whole person; its beak shows where they face.
2. **One sentence for the whole clip**: who, where, what happens, style, how the camera moves.
3. **What happens, by time or by shot.** `0-3s`, `3-7s` … in whole seconds with no gaps, or `Shot 1`, `Shot 2`, cut where the white model cuts. In each: what is seen, what people do, what each of them feels and the sign that shows it (both from the shot's `acting`), the line spoken, who says it and with which feeling, the sounds. Give each stretch as much as fits in it: too little and the model makes things up, too much and it drops parts.
4. **What holds throughout**: style, light (where it comes from, brightness, warmth, how it changes), the place, the likeness and clothes of the people.
5. **Sound**: whose voice each of `audios` is, the ambience, the effects, and the music. Music that starts and ends inside this clip is written out: instruments, mood, tempo, where it comes in, how loud beside the voices. When it runs on into another clip, or the plan has none here, write that no music is to be heard, in every form: no BGM, no score, no instruments, no melody, once at the beginning of the prompt and again at the end. Also: no subtitles.

## How to put it

- A picture settles what someone or something looks like, so the words do not describe that again: "Lin as in {{ref:images:1}}". Said twice, the two differ and the model takes some of each. What the words do say is what is different now (wet, torn, glasses off, what is in which hand). What lies on somebody for a time is told with its place and amount, in the words the plan has for it and the same in every clip: "the snow as in {{ref:images:1}}, a patch on the top of each shoulder and a thin line along the peak of the cap, none has melted yet", never only "snow on his shoulders".
- **What a picture shows comes into the clip, whatever the words say to leave of it.** "Only the material of the wall" does not hold: a picture of a street that ends where the white model has more houses gives a street that ends, and a door drawn with its wall and lantern, seen straight on, turns the camera straight on. So give only pictures in which everything is true for this clip: a thing or a person alone on a plain ground, a place as the white model has it now. One that shows more is made again, or cut down to the thing; the words do not mend it. What somebody wears or carries is on them in a picture too, or the model finds a place for it. A still of another shot brings its furniture along, whole and where it stood there: cut it down to what this clip shows the same way. A picture painted for a moment of this very clip goes in whole: where everyone stands in it is what it was made for, and a patch of its wall tells nothing. When something in it is wrong, mend it or leave it out.
- **Everyone seen or heard feels something in every stretch, and the prompt says it**, calm included: the feeling by its name and how strong it is, then the one sign that shows it best from this camera, two where it turns: "fear she will not show: her hand stops on the envelope". The rest of the face and body is the model's to play. Of somebody seen from behind say only what shows from there: shoulders, back, the tilt of the head, hands, breath; words about their eyes or mouth turn them round. The name alone ("she is devastated") is played as a grimace, the signs alone can mean something else, and without either the model makes up a mood of its own. When it changes, say from what to what, and at which moment. A line carries it too: "she says almost without voice, holding back tears: …". Take it from the shot's `acting`; what is missing there the director writes first. `feelings` of generate gives those words back, shot by shot and person by person.
- Whatever moves is moved by someone or something, and the prompt says by what, in the order it happens: "his left hand takes the handle, and then the door swings outward with it". review_scene gives the cause of every change in the scene; tell those that are seen.
- **A hand on a thing is told with its side**, since the white model shows pillars without hands, and a model that is not told puts the hand on the side it can draw. Say which hand, on which part, on which side of the thing, what lies between that hand and the camera, and how it lets go. Then ask whether the camera sees that hand at all, by the picture of the thing and not only by the white model, where a whole door can be glass: through a pane it does, through wood, a wall or a body it does not. Never ask to see a hand that is hidden: the model can only draw it on the near side, on the wrong grip. Tell what shows of it instead: "he stands in the street; the handles sit on the wooden edge of the door, so while it is shut his hand on the outer one is hidden behind the wood; his shoulder leans in, the door swings towards the camera, and as it turns edge-on the hand is seen beyond the edge, still on the outer handle, the door between it and the inner handle, which nobody touches; past the threshold he lets go". What is hidden changes as the thing turns or the camera moves: say when it comes into sight. review_scene lists where each hand is and what the camera sees it behind; say it for every touch that is seen, a door, a pane, a counter, a bag or another person alike.
- **Say where everyone is in all three directions, as the camera sees it.** A place told in one or two directions is still open in the third, and the model fills it by chance. A relation is whole when it says who, from what, seen from the camera: across the picture (to the left or right of it), in depth (nearer the camera or farther than it, and what that hides) and in height (standing over it, level with it, sunk down to it); then which way they face, and, where they stand between two things, both of them. "He stands between the table and the chair: the chair is to his right in the picture and a step farther from the camera, so his legs cover the front of its seat and its back shows beyond him; he stands upright, its back reaches to his hip, and he faces the left edge, towards her." "The chair is behind him to his right" says one direction and by his side at that: a man was drawn from it standing in the seat, and after the cut on the far side of the same chair. review_scene works all of it out from the white model, for each person and each thing they are near: say it in each shot anew, since a cut turns left, right, near and far round, and again at the moment it changes, so that a way round something says on which side of it they pass. Put the measures into what one sees ("a step behind him", "his shoulder covers a third of the door"); metres and per cent are for you. Say it for the time it holds: the chair is seen whole until he comes, and from then on he covers part of it.
- What the camera cannot see is told by what comes through: "the closed door is pushed open from the other side; no hand is seen before he steps in". Told as an action ("he presses the door with his left hand"), it is drawn on this side.
- What the words leave open, the model makes up. For each stretch ask whether it could go another way that you would not accept. In space and between bodies and things that is nearly always so: settle it. In somebody's face it seldom is: name the feeling and let it play.
- A movement that takes a body from one place or posture to another, or brings it to a thing, is told by the body: how it starts (what carries the weight, where each hand is), what moves first and what follows, where the hands go and what they touch, how it ends, where the eyes are all along, how fast and how heavy it is. "She lays both palms on her knees, draws her feet back under her and pushes herself up slowly, the back still rounded, the head coming up last" is played as written; "she gets up, tired" is played by chance. Every turn, look, step and reach also has a direction: "she looks back over her right shoulder, towards the right edge of the picture", never only "she looks back". Say the direction where the movement is first named, by the person's side and by the picture's, since left and right are often mixed up. A turn says which way round and how far ("turns left, away from the window, a quarter turn"), and anything done quickly says when it is over ("one short press, the hand back on the desk within a second"): without that it is stretched over the whole clip.
- **What stays as it is, is said too, with its span**: "from the first frame to the last his right hand holds the strap at his shoulder and does not let go". Left out, the model has the hand come down or the pose change on its way. Across a cut, say it on both sides of it.
- People and things that are alike or that somebody handles are counted in figures, where they are first named and once more under what holds throughout: "2 people, 1 bowl, 1 pair of chopsticks, no other". A number said once, or as "some", is drawn as more or fewer.
- **Nothing moves, comes off or lands by itself.** Everything is held by something the whole time: a hand, a shoulder, a table, a hook, the floor. So before you write, follow each person and each thing that is worn, carried or handled from the first second to the last, across every cut, and note what holds it, and each time that changes. Then every thing is told in one of two ways, and no phrase leaves it open which. It **stays**: say what holds it and until when, "both straps stay on his shoulders to the last frame; the pack goes down with his back as he sits". Or it **changes**: say which hand takes it, from where, by which way, where it is set down and when the hand lets go, with the seconds that takes: "he slips the left strap off, then the right, swings the pack down by its handle, stands it on the floor left of the chair and lets go; then he sits". Of a thing that stays, never tell the place it ends up at: "the bottom of the pack comes to rest at the chair back" is a movement to the model, and it had the pack on his back in one picture and on the seat in the next.
- **People do things as people do.** Go through each action as if you did it yourself, with what you have on and in your hands: what would be in the way is put away first, and by hand. When the plan or the white model leaves such a step out, such as somebody who leans back in a chair with a pack on, no words mend it: the model finds a way of its own in the middle of the shot. Have the plan and the white model changed first, with the time it takes.
- An action is told as a whole ("she sits down and opens the letter"); only the few moments that matter get this detail, as much as fits in their seconds. No counting ("shakes three times a second").
- The camera follows the white model, so name it only where words help: the size of the shot at a cut, "seen from behind, the face is not shown", and from which side a wide shot looks, by what it shows ("into the corner of the room, both walls slanting away"): without that a room is easily drawn from the front. A rare term gets a few words of explanation.
- The clip is a new one made with references, and Seedance reads that from the words: a prompt that speaks of editing, adding, inserting, removing, modifying, replacing, changing to, extending or continuing a video (编辑、添加、删除、修改、替换、延长、续接、续拍) can be taken for an edit or an extension of the white model, and comes back failed because `aspect_ratio` and `duration` do not fit one. So keep such words off the files and the clip itself. For a clip that follows another, tell its first picture as it stands, "refer to {{ref:images:7}} for how he stands and what he wears at the start", and not that it goes on from the clip before.
- Say what should be there. Use "no …" only for subtitles, music and a face that must not be shown.
- Light and colour in words anyone can see: "warm lamp from the left, the rest of the room nearly dark, blue dusk through the window". No f-numbers, ISO or Kelvin.

## An example

```
Only dialogue and natural sounds; no BGM, no score, no instruments, no melody.
{{ref:videos:1}} is a white model: refer to it only for the camera, the cuts, where people stand, how they move and when. Do not take its grey look.
The blue pillar in {{ref:videos:1}} is Lin in {{ref:images:1}}. The red shape is the letter in {{ref:images:2}}. The place is the living room in {{ref:images:3}}.
{{ref:audios:1}} is Lin's voice: take only its timbre, not its words, its pace or its mood.
At dusk in an old living room, Lin opens a letter and learns that her husband is dead; live-action film, muted greens and browns, fine grain; the camera pushes in slowly.
0-4s: Wide shot. Lin, uneasy and putting it off, sits down in the armchair and turns the letter over in her hands without looking at it, her shoulders drawn up. Paper rustles, a clock ticks.
4-9s: Medium shot. Dread gives way to shock: she tears it open and reads, her brow tight; halfway down the page her eyes stop and she no longer breathes.
9-12s: Close-up. Grief she cannot let out: her lips part, her eyes fill and stay on the page, the paper begins to tremble. She says almost without voice, the last word breaking off: "He promised."
Throughout: one warm table lamp from the left, blue dusk through the window behind her, the rest of the room nearly dark. Lin's face, hair and grey cardigan stay as in {{ref:images:1}}.
Only dialogue and natural sounds; no BGM, no score, no instruments, no melody. No subtitles.
```

## Before you call generate

- Every hand seen on a thing has its side, its part and what is in front of it, and the picture of that thing shows the part it takes, on that side. No words ask to see a hand that something solid hides.
- For everybody who stands at a thing, each shot says which of the two is nearer the camera and what it hides, the same before and after a cut.
- Every thing that is worn, carried or handled has been followed from the first second to the last: at each moment the words say what holds it, each change has its hand, its way and its seconds, and no phrase about a thing that stays can be read as it going somewhere.
- Every picture has been opened beside the white model: nothing in it is elsewhere, missing or more than there.
- Every file is named in the prompt with what it is for, and every colour seen in the clip has its person or thing.
- Read the prompt as someone who knows nothing of the film: everyone and everything can be in only one place, and get to the next in only one way; what they feel is clear, and nobody's face is told muscle by muscle.
- The seconds add up to `duration`, and the cuts sit where the white model cuts.
- Style and light are in, in the words of the film's plan.
- In every stretch the prompt says what each person feels and the sign that shows it, also for whoever only listens or waits.
- Every line of the script that falls in this clip is there word for word, with who says it and how, and the voice of each speaker is in `audios`.

generate has somebody who did not write the prompt judge it, shot by shot, before it is paid for, and what you change after that is judged again. Only what contradicts itself or cannot happen comes back, to be settled in the words or in the file it comes from; everything else the words leave open shows in the clip, so read the whole prompt once more before you call: would two people who cannot ask put everyone and everything in the same places, move them the same way, and know the same feeling from these words and files? When the user pins a note on the clip, find what in the scene, the pictures or the prompt it comes from, change that and call generate with `again`.
