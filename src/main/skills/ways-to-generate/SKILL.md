---
name: ways-to-generate
description: The one way a ForeLens film is generated - the 3D set and performance, the white model, the pictures and voices, one 480p sample for a whole scene, its check against the white model, its full size - with the few clips that are made without the white model, the model for each job, and what to do when a clip comes out wrong. Use it before you plan how a scene is generated, before you choose a model, and before you generate a scene again.
---

# Ways to generate

The film is settled in 3D, where changing it costs nothing, and generated once. The video model is given the white-model video for the camera, the cuts, the paths, the turns and the timing, the pictures for what everyone and everything looks like, the voices, and words for the performance. It copies all of it, mistakes included, so a mistake found late has been paid for. Left to itself the model knows well how doors, chairs and bodies behave; what it is shown it believes, so a white model in which a door opens by itself gives a film in which a door opens by itself.

## The steps

No step begins before the one above it has passed. generate checks this and turns a clip down that skips one. Each step is judged by somebody who did not do it, whom ForeLens brings by itself: you do not see what you left out. What they find is severe (it could not happen, or the story is lost), major (a viewer sees at once that it is not what was asked) or minor (seen only on a close look). Severe and major are mended and judged again; for minor nothing is made again. After three rounds that did not settle it ForeLens asks the user. Otherwise nobody waits for the user: they look at what is there and pin notes on it.

| Step | Passed when |
|---|---|
| 0. The plan | `write_plan`, by the director: the script works as a story, the look is settled and the same in every scene, and from the words of each shot two people who cannot ask would make the same, in space, movement, feeling, looks, light, camera, time and sound |
| 1. The set and the performance in 3D | check_scene has nothing open; sizes, walks, turns, hands and things are right to your own eye in every shot; then `review_scene`: someone who did not build the scene has found the cause of every change in it, none is left that could not be filmed, and each planned shot is told by what is seen |
| 2. The white model | `record_video`, kind white, the whole final cut, watched by you. Any change to the scene afterwards asks for a new review and a new recording |
| 3. The pictures and voices | everyone, every place and thing seen has a picture and everyone who speaks a voice, each judged on its own, all looked at and in use (the reference-pictures and voices-and-sound skills) |
| 4. The sample | the prompt judged by generate: nothing a viewer would notice is left to chance. Then the whole scene in one clip, 480p. The first scene of the film goes alone: the others begin once its clip has been held against its white model in every shot |
| 5. The check | the clip looked at and listened to by somebody who did not make it, against the plan, the prompt and the white model (below). While something severe or major is open, nothing is made from it: mend it where it comes from and make it again. When the user says it is good as it is, `accept_result` puts that down |
| The film | every scene has its video: `review_film`, by the director, judges it as a whole, across the scenes, before the user is asked to agree to it |
| 6. The full size | only when the user has asked for it larger |

Going back is part of it: what is wrong in a later step is mended in the step it comes from, and everything after it is done again.

## With the white model, or without

| What is seen | White model | Made with |
|---|---|---|
| Anyone or any place of the film, however short the shot | always | `seedance-2.5-text-to-video`: it takes the white model in `videos`, the pictures in `images`, the voices in `audios` |
| Words, charts, maps, screens, abstract effects, flat 2D animation when that is the film's style | none; code has the exact camera of the scene | `render_shot`, at no cost |
| Nobody, no place and no line of the film: a sky, a city from above, a texture behind a title | none | `kling-v4.5-preview-text-to-video`, `scenes` empty |
| Whatever the user themself asked for without the white model, such as a whole short from words alone in one clip | none | `kling-v4.5-preview-text-to-video`, or `kling-v4.5-preview-image-to-video` from a first frame, with what they said in `without_white_model` |

The last row is never your choice, not for the price, not for the length, not since a clip failed. A model that takes no `videos` never sees the white model: everything settled in 3D is lost, and so are the pictures and voices when it takes no `images` and no `audios`. **When the user names such a model or way, say so before anything is made**: what the film loses with it, in a sentence, and what you would do instead. Do not take the name of a model for a wish to give up the white model; they may not know that the two do not go together. Kling 4.5 makes a clip of up to 45 seconds that is of one piece and lively, and decides the camera by itself; it cannot be joined to clips made any other way, for people, places and voices differ.

Which model does which job is in list_models. There are no others.

## One clip for a scene

People, light and movement hold together inside one clip and drift apart between clips. So a scene that lasts up to 30 seconds is made whole, with the cuts of its final cut inside it. A longer one, or one with shots made by code, is made in as few stretches as it allows, cut where the final cut cuts, each from its own stretch of the white model (`from`, `to`), and the last picture of the clip before (`take_frame`) goes into `images` of the next: the hands, the things held and the light go on from there.

## Hold it against the white model

When a clip is back, ForeLens has put the outlines of its white model over the beginning, the middle and the end of every shot, in renders/compared, and somebody who did not make it has looked at these and at two pictures a second, and has read what was heard in it: every line, who says it and how, the sounds, the music. The report says what they found. Open the places they name and look yourself: what is so, you mend; what is not so, you say why. For any other moment call `photograph_shot` with the scene, a frame and the clip as `over`, `at` that second. When the report says that nobody could look, do all of it yourself; a clip with a shot nobody looked at is turned down as a finished row of the task table. Is each person in their place, at that distance from the others, at their size next to the table and the door, seen from that side, facing and walking where the white model has them? Do the cuts fall where it cuts? Are the faces, the clothes, the place and the number of things those of the pictures? Go through the changes `review_scene` listed: does each happen in the clip at that moment, and is its cause there? Does each person feel in each shot what the `acting` says? Hands, cloth and faces may leave the outline; a table edge may not. Report what you found with the clip, also what is not right.

## When a clip is wrong

Never send the same input again. Say what is wrong, find the step it comes from, mend it there, then generate with `again`:

| Wrong | Comes from |
|---|---|
| Someone in the wrong place, turned or walking the wrong way, a thing too large, a cut too late | the white model when it shows the same; else the prompt, which does not say which pillar is who or tells another movement |
| Two people further apart than in the white model, or the camera gone round to the front | the white model when it has them closer than people stand: the model moves them to where they would. About an arm's length and a half (1 to 1.2 m) between two who talk or hand something over. Else the prompt, which does not say from which side the shot is seen |
| A face, clothes, a room that differ | the picture, or a picture not in `images` or not named in the prompt |
| Stiff or wrong hands, a wrong expression, an action told too short or too long for its seconds | the words: say how the body does it |
| A strange voice, music that should not be there | the voice file, or the words on sound |

When only one shot of a scene is wrong, make that shot again from its own stretch and join it in with `place_real_video`. When the second try has not mended it, stop and tell the user what you found and what you propose: a change to the shot often does what another try does not.

## The full size

A sample is 480p. Once the user wants it larger, `seedance-2.5-draft-final` (for a Kling clip `kling-v4.5-preview-draft-final`) with `draft`, the file of the sample, and `resolution` makes its full size from the same files, words and settings. It costs several times the sample and has to be done within 7 days, so say both when the last scene is there, and put what they answer in `full_size_wanted`. When 480p is enough for them, the sample is the finished clip.

## A clip from a first frame

Only where the user asked for one. It copies its frame, with what is wrong in it, and makes up the rest. Paint the frame over the shot's own still from `photograph_shot`, with a finished frame of the same place beside it for the looks; hold it against the white model before the user sees it; tell the movement, with directions and seconds, in the prompt. When a frame comes out wrong, go back to its still: a change made on a change drifts.

A prompt that has worked:

```
Paint over {{ref:images:1}}, a plain 3D model of the shot, and make it a finished picture. The camera stays: every edge of the furniture, the door, the walls and the floor stays exactly where it is in {{ref:images:1}}, at the same size and the same angle, cut off by the frame at the same places. Every person stays at the same place, the same size, turned the same way; their body is a living one, not a doll. Nothing is added, moved, straightened or made whole.
{{ref:images:2}} is another shot of the same film: take from it only what things and people look like, never where they stand or the camera. <what is the very same in both: the table, the lamp, the walls, the light, Lin with her clothes>
<Who is who, by colour or place, with what each does here: hands, eyes, which way they face. {{ref:images:3}} is …>
<the film's style> No text.
```
