---
name: ways-to-generate
description: The one way a ForeLens film is generated - the 3D set and performance, the white model, the pictures and voices, one 480p sample for a whole scene, its check against the white model, its full size - with the few clips that are made without the white model, the model for each job, and what to do when a clip comes out wrong. Use it before you plan how a scene is generated, before you choose a model, and before you generate a scene again.
---

# Ways to generate

The film is settled in 3D, where changing it costs nothing, and generated once. The video model is given the white-model video for the camera, the cuts, the paths, the turns and the timing, the pictures for what everyone and everything looks like, the voices, and words for the performance. It copies all of it, mistakes included, so a mistake found late has been paid for. Left to itself the model knows well how doors, chairs and bodies behave; what it is shown it believes, so a white model in which a door opens by itself gives a film in which a door opens by itself.

## The steps

No step begins before the one above it has passed. generate checks this and turns a clip down that skips one. Each step is judged by somebody who did not do it, whom ForeLens brings by itself: you do not see what you left out. What they find is severe (it could not happen, contradicts itself, or the story is lost), major (a viewer sees at once that it is not what was asked) or minor (seen only on a close look). Up to the sample only severe is sent back. The plan and the white model are judged once and go on when you have changed them; of the prompt, which is what the model gets, whatever you change is judged again. The rest is noted and comes to the user with the sample, which costs little and is there in minutes: get there soon. Major is mended before the full size. A scene that has no clip yet is held back by its prompt three times at the most: mend what was found and call generate again, and the third time it is made whatever is left, which the user reads beside the sample; mend that in the next version. From then on, and for pictures and white models, when something severe was made three times and is still there, mend it and call the tool again all the same: ForeLens puts the question to the user by itself, on a card that comes up in the middle of that call, also in the background. Before the call there is no card to wait for. Otherwise nobody waits for the user: they look at what is there and pin notes on it.

| Step | Passed when |
|---|---|
| 0. The plan | `write_plan`, by the director: the script works as a story, the look is settled and the same in every scene, and from the words of each shot two people who cannot ask would make the same, in space, movement, feeling, looks, light, camera, time and sound |
| 1. The set and the performance in 3D | check_scene has nothing open; sizes, walks, turns, hands and things are right to your own eye in every shot; then `review_scene`: someone who did not build the scene has looked for the cause of every change in it, and nothing is left that could not be filmed or contradicts the plan |
| 2. The white model | `record_video`, kind white, the whole final cut, watched by you. Any change to the scene afterwards asks for `review_scene` again, which does not judge a second time, and a new recording |
| 3. The pictures and voices | everyone, every place and thing seen has one base picture and, where the plan has them otherwise, a picture of that state drawn from it and everyone who speaks a voice, each judged on its own, all looked at and in use (the reference-pictures and voices-and-sound skills) |
| 4. The sample | the prompt judged by generate, as it is sent: nothing in it contradicts itself or cannot happen. Then the whole scene in one clip, 480p. A scene goes the moment its own white model holds and the pictures and voices of those in it are in use, whatever its place in the film and however far the others are; several go at once. `library` says at its end what each still waits for |
| 5. The check | the clip looked at and listened to by somebody who did not make it, against the plan, the prompt and the white model (below). While something severe is open, nothing is made from it: mend it where it comes from and make it again. What is major goes to the user with the clip. When the user says it is good as it is, `accept_result` puts that down |
| The film | every scene has its video: `review_film`, by the director, judges it as a whole, across the scenes, before the user is asked to agree to it |
| 6. The full size | only when the user has asked for it larger (agreeing to the film or saying to go on is not that), and nothing major is left in the sample |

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

People, light and movement hold together inside one clip and drift apart between clips. So a scene that lasts up to 30 seconds is made whole, with the cuts of its final cut inside it. A longer one, or one with shots made by code, is made in as few stretches as it allows, each from its own stretch of the white model (`from`, `to`).

**A shot is made in one piece.** Two clips of the same view, however exactly the second is asked to begin as the first ended, are drawn apart and never meet: people, table and door are a little larger or elsewhere, and the picture jumps. A last frame given along does not mend it. So stretches meet only at a cut to a clearly different shot, from the other side, another size, another place, and ForeLens refuses one that breaks off or is joined inside a shot. Where the camera pushes in, pulls back or follows, all of that move is in one clip. A shot longer than 30 seconds cannot be made: give it a cut to something else.

Settle each join before either side is made:

- Cut where something carries the eye across: a look, a turn, a line that begins, a change of size. Put down for both sides where everyone is, how they stand, where they look, what is in which hand and which way things move. The last picture of the clip before (`take_frame`) may go into `images` of the next for the clothes, the things held and the light, never for its framing: say so in the prompt.
- Keep a movement of a body on one side of the join, or let the second shot begin when it is over. Where the second one has to come into it, its words say how far it has got ("the lid is already half open, his thumb still on its edge"), or it is done all over again.
- Record both stretches a little longer at the join than the final cut has them, half a second or more, so that each is a whole number of seconds. `place_real_video` takes a clip in part (`from`, `to`), so you choose the frame each side is cut at.
- Then look at both sides together, half a second of each: pose, eyes, hands, things, light, the sound of the room, how loud and from how near the voice is. What does not meet is made again; a dissolve does not hide it.

## Shots drawn by code

Whatever has to be exact, words, figures, maps, screens, how a thing works inside, is a page that `render_shot` films. The drawn-by-code skill says how such a shot is made so that it is understood.

## Hold it against the white model

When a clip is back, ForeLens has put the beginning, the middle and the end of every shot beside its white model, whose outlines are drawn over them, in renders/compared, and somebody who did not make it has looked at these and at two pictures a second, and has read what was heard in it: every line, who says it and how, the sounds, the music. The report says what they found. Open the places they name and look yourself: what is so, you mend; what is not so, you say why. For any other moment call `photograph_shot` with the scene, a frame and the clip as `over`, `at` that second. When the report says that nobody could look, do all of it yourself; a clip with a shot nobody looked at is turned down as a finished row of the task table. Is each person in their place, at that distance from the others, at their size next to the table and the door, seen from that side, facing and walking where the white model has them, and in front of or behind the same things? Do the cuts fall where it cuts? Are the faces, the clothes, the place and the number of things those of the pictures? Go through the changes `review_scene` listed: does each happen in the clip at that moment, and is its cause there? Does each person feel in each shot what the `acting` says? Hands, cloth and faces may leave the outline; a table edge may not. Report what you found with the clip, also what is not right.

## When a clip is wrong

Never send the same input again. Say what is wrong, find the step it comes from, mend it there and leave the rest of the words as they are, since they made what is right, then generate with `again`:

| Wrong | Comes from |
|---|---|
| Someone in the wrong place, turned or walking the wrong way, a thing too large, a cut too late | the white model when it shows the same; else the prompt, which does not say which pillar is who or tells another movement |
| Two people further apart than in the white model, or the camera gone round to the front | the white model when it has them closer than people stand: the model moves them to where they would. About an arm's length and a half (1 to 1.2 m) between two who talk or hand something over. Else the prompt, which does not say from which side the shot is seen |
| Someone standing inside a chair, or on the other side of a thing than in the white model or in the shot before | the words, which do not say who is nearer the camera and what that hides |
| A face, clothes, a room that differ | the picture, or a picture not in `images` or not named in the prompt |
| A hand on the wrong side of a door, a pane or a table, or passing through it | the words, which do not say the side and what is in front of the hand, or ask to see a hand that the wood hides; or the picture of the thing, which shows only one of its sides |
| An action that waits too long, begins too late or needs longer than its seconds, a sound too loud or at the wrong moment, a fault that stands only in seconds the shot can do without | the cut, and no new clip, also when a review says to film it again: take the seconds that are right, begin the shot later or leave it for the next one earlier, go to the next shot when the fault is past, let the shot last as long as they need and have the plan say so, turn the sound down or put another in its place. Seconds are also won inside a shot: where camera, people and light hold still, take out what lies between two frames that are as good as the same, picture and sound alike, so that the hand is back down before the cut. Measure that the two differ no more than two frames beside each other do. When a thing, a hand, a person comes to rest a little elsewhere after a cut than before it, cut while it is still on its way: nobody has seen where it came down, and the next shot has it there, with the sound of its landing on the cut. What a clip has before and after the seconds that are used is looked through first: the reach that is missing is often there. A new clip draws everything anew and loses what was right |
| Stiff or wrong hands, a wrong expression, an action that is not told to its end | the words: say how the body does it. Of a face: when the feeling is one and plain, name it better; when it turns or is hidden, and the face is near enough to be read, write out what brow, eyes and mouth change from and to (the seedance-video-prompt skill, "When the face is written out") |
| A leap, a blow or a thrown thing without force, everything at one even speed | the pause before and the burst after, first in the white model, then in the words; in an animated film the drawn-movement skill says how |
| Refused by the service, nothing made | the reason it gives. Never send it again as it is. When it names something the story does not need, change that one thing; when the story needs it, or no reason is given, tell the user which shot it is and offer another way to show it: a sound, a shadow, the face of somebody who sees it |
| A strange voice, music that should not be there | the voice file, or the words on sound |

When only one shot of a scene is wrong, make that shot again, whole, from its own stretch and join it in at its cuts with `place_real_video`. When it shows nearly the same view as the shot before it, make the two again as one, or give it a clearly different camera first. When the same fault is there after the second try, no third one goes out with only other words: draw the moment first (reference-pictures, "One moment of a shot"), when it is a size, a hand or the feeling a face ends in; when the reason is that the seconds are too few, the plan takes acts out or gives the shot more time. When that does not mend it either, stop and tell the user what you found and what you propose: a change to the shot often does what another try does not, such as a camera from where the hand and the thing are both plain, a cut just before the touch and one just after it, or showing only what the touch does.

One fault comes back however it is told: a clip that cuts back to a view it has shown before shows it as it was then. Something was switched, opened, broken or put down in between, and the picture after the cut has it on, shut, whole or up again; two clips in a row lit a lamp anew and stood its lever up. More words do not mend it. Make the shots after the change as a stretch of their own, given only pictures of how things are by then and none of how they were; its words say how things are from the first picture on and do not name the change. A stretch too short to be sent is recorded longer, with stillness before or after, and trimmed when it is joined in.

**A small spot.** When all of a clip is right but one small place in it, a finger that points where the hand should lie flat, a puff of breath in a warm room, it need not be filmed again, as long as the camera and that place hold still for as long as the fault is seen and nothing passes in front of it: measure that on the frames first. What was behind a thing that should not be there is taken from a moment of the same clip that does not have it. Otherwise take a frame of this clip and have an edit model change that one thing in the whole frame, all else as it is. The model gives the frame back a few pixels off and sharper than the clip: scale it to the clip's size, measure on what stands still round the spot, an edge of the table, how far it has moved, move it back by that, and make it as soft as the clip. Then lay only that spot back over the same place, with a soft edge, for as long as the fault lasts, and look at every frame for a seam, a jump in colour or a limb that no longer joins. Nothing comes from another shot or another picture. Where the place moves, turns or is covered for a moment, the shot is made again. One kind may move: a speck that should not be there at all, a few pixels large, clearly lighter or darker than the plain things round it, a dab of snow on a turning wheel. Find it anew in every frame by its brightness close to where it was in the frame before, fill it from what is round it (`cv2.inpaint`), and touch nothing else; then look at the frames one after the other, enlarged, first those where something else as bright passes behind it. A small part that passes through a thing, a fingertip that lies on the paper and is behind it some frames later, is kept where it was: cut out of the last frame that has it right, moved along with the hand it belongs to, measured in every frame. Write the clip back with its own colour values and only the spot changed: turned to RGB and back, the whole picture gets darker by a shade.

## The whole film

When every scene has its video, watch them in a row before `review_film`, twice. First only for what is told: does each scene bring what the next one needs? Then only for time: where do you know already what you are being shown, and where is it gone before you felt it? Play it once without its sound too: who these people are and what happens should still be clear. What is told twice goes. A shot that stays after it has been read is shortened in the scene's final cut, with the lines on the timeline, and its clip joined in again only as far (`to`). A moment that is missing is planned, built and made; a cut, a faster pace, music or a narrator does not take its place. Then stop: when another pass only makes it different, it is done.

The film is the videos that stand in its scenes: ForeLens plays them one after the other and exports them. A version of the whole put together beside them, to show or to try a sound, changes nothing in it. So mend picture and sound scene by scene, put each back with `place_real_video` (a sound mended for the whole scene goes into `sounds`, with `own_sound` false), and only then put the whole together again.

## The full size

A sample is 480p. Once the user wants it larger, `seedance-2.5-draft-final` (for a Kling clip `kling-v4.5-preview-draft-final`) with `draft`, the file of the sample, and `resolution` makes its full size from the same files, words and settings. It costs several times the sample and has to be done within 7 days, so say both when the last scene is there, and put what they answer in `full_size_wanted`. When 480p is enough for them, the sample is the finished clip.

## Several shots from one picture

When the user asked for a clip without the white model, `kling-v4.5-preview-image-to-video` takes one picture, and that one can be a storyboard: people, place and things then hold from shot to shot, which words alone do not give.

1. The sheet: an edit model, with the pictures in use of everyone and of the place in `images`, makes one picture of the film's shape, "divided by thin white lines into exactly <four> equal panels, two rows of two, each panel a finished frame of the same film", then for each panel its size, who is where, what they do and feel. No text and no numbers. Four panels are what has been tried; the more there are, the smaller and vaguer each gets.
2. Look at every panel as at a finished frame. What is wrong in it (a bowl on the wrong side, a boot seen from the wrong end) is filmed as it is.
3. The clip: the sheet as `image`. The prompt begins "The first picture is a storyboard of <four> panels, not a frame of the film: read it left to right, top to bottom. Start full screen from the first panel. Never show the grid, a split screen or white dividing lines." Then second by second: "3-6 s, panel 2: hard cut to …", with what moves, which way, and what is felt. When the last moment matters, its picture goes into `end_image`.

Where people stand, how the camera moves and how one panel gets to the next is still the model's to decide: it does not take the place of the white model. Where a body and a thing cross each other's way (a door closing behind someone, sitting down on a chair, a hand taking a cup) this model has let one pass through the other. Go through every such moment frame by frame, and where one is in the shot, propose the white model and Seedance to the user.

## A clip from a first frame

Only where the user asked for one. It copies its frame, with what is wrong in it, and makes up the rest. Paint the frame over the shot's own still from `photograph_shot`, with a finished frame of the same place beside it for the looks; hold it against the white model before the user sees it; tell the movement, with directions and seconds, in the prompt. When a frame comes out wrong, go back to its still: a change made on a change drifts.

A prompt that has worked:

```
Paint over {{ref:images:1}}, a plain 3D model of the shot, and make it a finished picture. The camera stays: every edge of the furniture, the door, the walls and the floor stays exactly where it is in {{ref:images:1}}, at the same size and the same angle, cut off by the frame at the same places. Every person stays at the same place, the same size, turned the same way; their body is a living one, not a doll. Nothing is added, moved, straightened or made whole.
{{ref:images:2}} is another shot of the same film: take from it only what things and people look like, never where they stand or the camera. <what is the very same in both: the table, the lamp, the walls, the light, Lin with her clothes>
<Who is who, by colour or place, with what each does here: hands, eyes, which way they face. {{ref:images:3}} is …>
<the film's style, without what it says of people, places and light not seen here> No text.
```
