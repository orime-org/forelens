---
name: voices-and-sound
description: How the sound of a ForeLens film is made - dialogue spoken by the video model with the performance, one voice for each character that stays the same in every clip, ambience, effects and music - and when sound from outside is laid under a finished clip or a clip's sound is taken apart. Use it before the first video in which anyone speaks, and whenever a voice, an effect or music is made or changed.
---

# Voices and sound

The video model makes the sound together with the picture: the words with the mouth, the breath with the body, the footstep with the foot, the room around them. That is where a line gets its life; a line recorded apart and laid over a finished picture sounds dry and beside the performance. So the first choice for every sound is the clip itself, and what is made outside only fills a gap or replaces what came out wrong.

| Sound | Made by |
|---|---|
| Dialogue, breath, laughing, crying | the video model, with the character's voice given as a reference |
| Ambience and effects | the video model, from the words of the prompt |
| Music heard in the scene (a radio, someone playing) | the video model |
| The score, when it starts and ends inside one clip | the video model, from the words of the plan |
| The score, when it runs on into another clip | one piece for the whole stretch, laid under the joined clips |
| Something missing or wrong in a clip that is otherwise right | from outside, laid under it |

## One voice for each character

A model remembers no voice from clip to clip: without a reference it gives the same person another voice every time. So every character who speaks has one sound file in the asset library, the user has agreed to it, and the same file goes into `audios` of every clip in which they say something. ForeLens turns a clip with their line down without it. The file gives the timbre only: who is speaking. What is said and how it is said, loud, hoarse, laughing, close to tears, comes from the prompt, so one calm recording serves for every mood.

Where the voice comes from, the first that is there:

1. A recording the user gave.
2. A clip the video model made in which the character speaks alone and which the user likes.
3. A clip made for this: the agreed picture of the character in `images`, the model the film is made with, its lowest resolution, 8 to 10 seconds, `scenes` empty. They look a little past the camera and say two or three sentences that suit them, in the film's language, steady and unhurried, in their everyday voice; say in the prompt what the voice is like (age, pitch, rough or clear, slow or quick, accent), that the room is quiet, and no music. This is the voice as the model itself plays this person, so it fits the face and the acting.
4. A voice from words (a voice design model): only when the user wants to choose among voices before there is a picture.

Then:

- Take the stretch in which the character speaks alone with `take_sound`: 5 to 10 seconds, one person, nothing else heard, no music, no shouting.
- Put it into the library with `add_to_library`, `shows` the character's name. You cannot hear it: the user listens and says whether it is right, the same way they agree to a picture (a row of the director's task table with the file in `files`, or ask_user), and then it is noted with `agreed`. When the user has left such choices to the crew, note it and tell them which one it is.
- The agreed file is never made anew for a later clip, also not when a line came out badly. Another voice means that every clip with that character is made again: say so before you change it.

## In the prompt

`audios` hold the voice of everyone who speaks in the clip, each named: "{{ref:audios:1}} is Lin's voice: take only its timbre, not its words, its pace or its mood." With several speakers say of each line who says it, by name and by what is seen of them ("Lin, on the left, without looking up, says coldly: …"), and never let two speak at once. Before each line comes how it is said: loudness, pace, what the voice does ("almost in a whisper, the voice breaking on the last word"). Name the language when it is not the prompt's own. The words stay exactly as in the script.

A model that takes no `audios` cannot keep a voice. Most models that start from a first frame are such: make a shot with a line from references, and give the frame as one of its `images`. A clip that goes on from a finished one (an extend model) takes the sound over from it.

The stand-in voice of the previz only shows when a line is said and how long it takes. It is never a reference and never in the film.

## Music

Ask first: does this music go on after this clip ends?

- **No**, it belongs to this clip: write it into the prompt, in the words of the plan: instruments, mood, tempo, where it comes in, how loud beside the voices, where it stops.
- **Yes**: clips made apart each make up a piece of their own, and at the cut one breaks off and another begins. Say in each of these prompts that no music is heard (no BGM, no score, no instruments, no melody), at the beginning and at the end, make one piece for the whole stretch with a music model, and lay it under with `place_real_video` and its `sounds`, quieter where someone speaks.

## Filling a gap, taking apart

`place_real_video` lays sound under the finished clips: `sounds` with the file, the second it starts at and how loud. Use it for the score above, and for an effect the clip lacks.

A clip whose picture and acting are right but whose sound is not: do not throw it away. `take_sound` gets its whole sound; a model for stem separation (`list_models` for audio: names with "stem" or "separation") takes it apart into voices, effects and music; then `place_real_video` with `own_sound` false and, in `sounds`, the parts that stay together with what replaces the rest. That is how music which came uninvited is removed, or changed, without touching a word. Do this only with a clip that has music: where there is none, the part named music can be a second copy of the voice, so leave it out.

When the voice itself is wrong, make the clip again; a line dubbed over it is the last resort, and only when the user asks for it.
