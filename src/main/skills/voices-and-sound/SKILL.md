---
name: voices-and-sound
description: How the sound of a ForeLens film is made - dialogue spoken by the video model with the performance, one voice for each character that stays the same in every clip, ambience, effects and music - and when sound from outside is laid under a finished clip or a clip's sound is taken apart. Use it before you write what is heard in the shots of the film's plan, before the first video in which anyone speaks, and whenever a voice, an effect or music is made or changed.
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
| The sounds of what is seen (steps, a bowl set down, cloth, a door), missing or wrong in a clip that is otherwise right | made from its finished picture, laid under it |
| Something that is heard and not seen | from words, laid under it |
| A narrator, whom nobody ever sees | from words, the whole narration in one go, laid under the pictures |

## What is heard, and why

A list of everything that could make a noise is heard as noise. Settle for each stretch of a scene:

- **What is in front?** One sound, two at the most: a line, the kettle, her breath. When someone speaks it is the line. The rest lies behind it or is left out.
- **What is always there?** Each place has a quiet of its own: a fridge, rain on glass, a far road. It never breaks off, least of all in a silence, which without it sounds like a fault.
- **What goes away?** Before the moment that matters take a sound out rather than putting one in: the fridge stops, the street is gone, and everybody listens.
- **Who hears it?** The sound can be with one person: dull behind a door, everything far off after bad news.
- **What need not be seen?** A car that stops outside, a plate in the next room: heard, it tells as much as a shot of it, and leaves the viewer something to picture.
- **Will a telephone play it?** What lives only in the depth, an engine far off, a rumble, thunder, is nothing on a small loudspeaker. When the story needs it, it has something higher in it too: a window that rattles, a cup that rings.
- **What is the music for?** It does not say again what the faces say. Let it come in once something has happened, and leave before anyone is used to it.

## One voice for each character

A model remembers no voice from clip to clip: without a reference it gives the same person another voice every time. So every character who speaks has one sound file in the asset library, and the same file goes into `audios` of every clip in which they say something. ForeLens turns a clip with their line down without it. The file gives the timbre only: who is speaking. What is said and how it is said, loud, hoarse, laughing, close to tears, comes from the prompt, so one calm recording serves for every mood.

Where the voice comes from, the first that is there:

1. A recording the user gave.
2. A clip the video model made in which the character speaks alone and which the user likes.
3. A clip made for this: the picture in use of the character in `images`, the model the film is made with, its lowest resolution, 8 to 10 seconds, `scenes` empty. They look a little past the camera and say two or three sentences that suit them, in the film's language, calm, steady and unhurried, in their everyday voice; say in the prompt what the voice is like (age, pitch, rough or clear, slow or quick, accent), that the room is quiet, and no music. This is the voice as the model itself plays this person, so it fits the face and the acting.
4. A voice from words (`qwen3-tts-voice-design`): only when the user wants to choose among voices before there is a picture.

Then:

- Take the stretch in which the character speaks alone with `take_sound`: 5 to 10 seconds, one person, nothing else heard, no music, no shouting.
- Put it into the library with `add_to_library`, `shows` the character's name. You cannot hear it: ForeLens listens and the report says who is heard, how old, with what kind of voice, saying what, and whether that fits the character and the words. Hold against it that one person speaks alone in that stretch, note it with `in_use` and tell the user whose voice is there to listen to. They pin a note when it is not right.
- The file in use is never made anew for a later clip, also not when a line came out badly. Another voice means that every clip with that character is made again: say so before you change it.

## In the prompt

`audios` hold the voice of everyone who speaks in the clip, each named: "{{ref:audios:1}} is Lin's voice: take only its timbre, not its words, its pace or its mood." With several speakers say of each line who says it, by name and by what is seen of them ("Lin, on the left, without looking up, says coldly: …"), and never let two speak at once. A voice from elsewhere is told as one: "Wang's voice from the next room; nobody in the picture speaks". A clip that is given a voice likes to use it: one of two people bent over a watch came back with a sentence nobody had written. So say of every clip with `audios`, once for the whole of it, that only the lines in quotes are spoken, and that apart from them nobody says, hums or whispers anything and mouths stay as people keep them who are silent; and of a stretch without a line, where mouths are seen, that nobody speaks. A clip longer than what happens in it is filled with talk as well. Before each line comes what the speaker feels and how it is said: loudness, pace, what the voice does ("ashamed, almost in a whisper, the voice breaking on the last word"). Where one word decides what the line means, say that the weight is on it, and let the face change there. Somebody who has just run, climbed, wept or fought cannot speak evenly: say how the breath breaks the line, since the voice in `audios` was recorded at rest. A line without it is read out in any mood, so a calm one says so too: "calm and friendly, at an even pace". Name the language when it is not the prompt's own. The words stay exactly as in the script. One case is different: a character that came back with a wrong reading or as another word twice may be written in the prompt, and only there, with a common one that has just the sound it should have; the script, the timeline and any subtitle keep the right one. That is worth one try and does not always help; then the director finds another word.

A model that takes no `audios`, such as Kling 4.5, cannot keep a voice.

The stand-in voice of the previz only shows when a line is said and how long it takes. It is never a reference and never in the film.

## A narrator

A voice nobody in the film belongs to is made with `qwen3-tts-voice-design`: its `prompt` is the words, its `voice_description` who speaks and how (age, pitch, rough or clear, how fast, how near), its `language` the film's. Two runs with the same description need not give the same person, so the whole narration of a film is spoken in one run, with a blank line where a pause should be, and never sentence by sentence. Have it listened to with `listen`: every word there, once, read right, at one pace. The report says at which seconds nothing is heard; that is where one sentence ends and the next begins. Take each with `take_sound` and give it as the `file` of its line on the timeline, and set the lengths of the shots by them before the pictures are made, since the voice cannot be stretched afterwards without being heard. In the finished scene it is laid under the clips with `sounds`, at the second its line has on the timeline. When words change, make the whole run again if the new sentence would come from another mouth.

A character who tells the story from off the screen is no narrator: they have the voice in use of that character.

## Music

Ask first: does this music go on after this clip ends?

- **No**, it belongs to this clip: write it into the prompt, in the words of the plan: instruments, mood, tempo, where it comes in, how loud beside the voices, where it stops.
- **Yes**: clips made apart each make up a piece of their own, and at the cut one breaks off and another begins. Say in each of these prompts that no music is heard (no BGM, no score, no instruments, no melody), at the beginning and at the end, make one piece for the whole stretch with `lyria-3-pro-music`, and lay it under with `place_real_video` and its `sounds`, `music` true. It goes down by itself under every line of the timeline and comes back after it, so `volume` only says how loud it is where nobody speaks.

The prompt of such a piece is its course beside the pictures, so write it only when the lengths of the shots are settled:

- First that it is instrumental, how long it is, its key and beats a minute, the few instruments there are, and what it is for in this film.
- Then stretch by stretch with its times (`[00:00 - 00:12]`): what plays, how strongly, and what it leaves to the picture. Ask of each stretch who has the viewer's ear, a voice, a sound or the music. Under talk there are fewer instruments and no tune in the range of the voices, which helps more than turning all of it down; where nobody speaks the tune may come forward. What steps back also gets a way to come back: one instrument first, not all at once.
- Never leave the depth alone: a bass by itself is nothing on a telephone. And silence once at most, just before what matters.
- The times are kept roughly and no two runs are alike. Have it listened to, find in the report where its turn really is, and lay the piece in so that this falls on the turn of the film.

## Filling a gap, taking apart

`place_real_video` lays sound under the finished clips: `sounds` with the file, the second it starts at and how loud. Use it for the score above and for what the clip lacks.

Give it every sound as a file of its own. The user can take the film into an editing program, where each of these lies on a track by itself and can be moved, turned down or exchanged; what was mixed into one file, or into the sound of a clip, cannot be taken out again there. So do not mix music, effects and the sound of a room together with a command first: cut a sound to length or fade its end if it needs it, and lay each in by itself. Mark what somebody says (`voice`), a narrator or a line recorded anew, so that it lies with the dialogue there.

What is seen and not heard, or heard wrong, is made from the picture and not from words: `hunyuan-video-foley` watches the clip and puts every step, touch and fall at the moment it happens, all of them in one go. Made from words, a sound knows neither when nor how hard, and has to be tried and pushed about one by one.

- `video` is the finished clip without the sound it has now, or the stretch that needs it, 15 seconds at most: `take_clip` with `silent`. The picture has to be the one that stays, so cut first.
- The prompt names in a line what is seen to make a sound, in order, with what it is made of ("a thick china bowl set down on wood, a small paper unfolded"), then how quiet the place behind them is; at its end: no voice, no music. Leave out what makes no sound anybody would hear.
- It comes back as a sound file of the same length. Lay it in at the second its stretch begins, beside the clip's own sound when that is right but thin, or in place of its effects: the clip taken apart, `own_sound` false, its voices and this.
- Where people are in the picture it may make them talk, in any language, though the prompt says no voice, and there is no way to turn that off. Listen to all of it with `listen` before any of it is laid in; a stretch that sits at the right moment may still be a word. With a voice in it, or the sounds at the wrong moments, do not run it a second time: make the one or two sounds that matter from words, each by itself, find in the report where in its file the sound begins, and lay it in so that this falls on the moment seen in the clip.
- Its loudness is its own: a bowl may stand out too far or the steps be lost, so set `volume` by the levels in the report.

Otherwise only what is not seen, a phone in the next room, a car that stops outside, is made from words (`sfx-1.6-text-to-audio`).

How loud the whole is, is ForeLens's work: joined clips are made equally loud by their voices, a clip nobody speaks in keeps its place beside them, joins do not click, and the scenes of the film play equally loud one after another. The mix a clip came with stays as it is. So do not even out a clip by `volume`; when a voice is drowned inside a clip, take the clip apart as below. ForeLens knows when somebody speaks from the lines on the timeline: keep them where they are said in the finished clip.

Clips made apart each make up the sound of the room, so tell that of a place in the same words in every clip there. Where the plan has the next scene heard before it is seen, take its sound out of the next clip with `take_sound` and lay it under the last second or two before the cut.

A clip whose picture and acting are right but whose sound is not: do not throw it away. `take_sound` gets its whole sound; `seed-audio-1.5-stem-separation` takes it apart into voices, effects and music; then `place_real_video` with `own_sound` false and, in `sounds`, the parts that stay together with what replaces the rest. That is how music which came uninvited is removed, or changed, without touching a word. Do this only with a clip that has music: where there is none, the part named music can be a second copy of the voice, so leave it out.

You cannot hear what you mixed, so have it listened to with `listen`: the few seconds you changed, and once more the whole when it is joined. Hold what is heard against what is seen in those seconds, and read the loudness beside it: under −38 dBFS is a rustle, whatever it is called. The same second of room sound used twice in a row is heard as a repeat, so take a longer stretch or another one; one recorded step or knock used again and again is too, so take two or three and change between them. When the report names seconds in which nothing at all is heard, lay the quiet of the place under them: a clock that ticks out of a void sounds broken.

A small sound of things that touch, paper unfolding, cloth, a wheel on snow, is hardly ever named right by somebody who sees no picture: one hears a page torn, the next one water. That it is called something else is no fault of it. Ask three things: does it come at the moment the thing is seen to move, is it as loud as such a thing is, and is there nothing in it that cannot be there, a voice, music, a door? When two tries from the picture have not brought it, leave the sound of the place alone in that spot, which is right as it is, and tell the user in a line what is not heard there. The film does not wait for it.

When the voice itself is wrong, make the clip again; a line dubbed over it is the last resort, and only when the user asks for it.
