---
name: ways-to-generate
description: Which way of generating fits which job in a ForeLens film - a picture from words, a picture from pictures, a set of related pictures in one go, a video from reference pictures, from a first frame, or from words alone - and how a clip made from a first frame keeps the proportions, the place and the movement of the white model. Use it before you plan how a scene is generated, and before you choose a model for any picture or video.
---

# Ways to generate

A model remembers nothing from one call to the next. What two results have in common comes from only two things: they were made in the same call, or they were made from the same picture. Words alone never do it: "the same office" written twice gives two offices. So ask of every picture and every clip: **what must be the same here as elsewhere in the film, and which picture carries it?**

## What each way holds

| Way | What it holds | What it makes up | Fits |
|---|---|---|---|
| Picture from words (`…-text-to-image`) | nothing you have already | everything the words leave open | the first picture of someone or something, when there is nothing yet to go by |
| Picture from pictures (`…-edit`, takes `images`) | what the given pictures show, as far as the prompt says to keep it | what they do not show: the other side of a room, a hidden hand | a frame of a shot, painted over its own still; a change to a picture; another view or moment of what a picture shows |
| A set in one call (`seedream-v5.0-lite-edit-sequential`, `max_images`) | people, place, things and light from picture to picture of the set | where everything stands, how large it is and from where it is seen, even with a still for each picture | looks tried out together; never the frames of shots, whose camera and proportions are settled |
| Video from references (takes `images`, often `videos` and `audios`; `…-reference-to-video`, and Seedance's `…-text-to-video`) | likeness, place and things from the pictures; camera, cuts and paths from the white-model video; each character's voice from `audios` | the exact composition of a frame | scenes and shots with people and places that come back. This is the usual way in ForeLens |
| Video from a first frame (`…-image-to-video`, takes `image`, often `end_image`) | that one frame, exactly, with what is wrong in it | everything the frame does not show, every voice, and the whole movement: it never sees the white model | a shot whose opening or closing picture must be exactly this one; a picture that comes to life |
| Video from words (no input for pictures) | nothing | everything | a clip outside the story, with no one and no place that is seen again |

list_models says beside each model what it takes; that, and not its name, tells which way it is.

## Choosing for a shot

- Is anyone or any place in it seen in another clip? Then words alone are out.
- Does anyone say a line in it? Then it needs a model that takes `audios`, so that they sound as in every other clip (the voices-and-sound skill).
- Does the shot have to open or end on one exact picture? If not, make it from references: the white model says how it is shot, and the same agreed pictures go into every clip.
- If it does, a first frame is right, and the next part is what it takes.
- Does it go straight on from a finished clip? An extend model carries on from that clip.

## A frame is painted over its own still

A clip made from a first frame copies that frame: a table too large in it is too large to the end, someone turned to the wall walks out of the wall. So a frame has two things to get right, and each comes from a picture of its own:

- **Where everything is, how large, seen from where**: from the still of that very shot. `photograph_shot` takes it through the shot's camera at the frame the clip starts on.
- **What everything looks like**: from a finished frame of another shot in the same place, or, for the first one, from the agreed views of the place. The sheets of the people and things go in too.

One call of an edit model for each frame, with the still as the first of `images`. In a trial with one room and four shots, nano-banana-3-edit kept the camera, every size and the look of the room in all of them; seedream-v5.5-edit kept the camera and the sizes too, but put in a table the still did not have; a set made in one call kept the look and lost the camera in every picture.

1. Start with the frame that shows most of the place. Hold it against the white model (below) and get it right: the others take their look from it.
2. Every other frame goes over its own still, with that finished frame beside it.
3. When a frame comes out wrong, go back to its still and say in the prompt what went wrong. A change made on a change drifts: after three rounds the things in it have another size.
4. Another day or light in the same place: the same way, saying what has changed.

A prompt that has worked:

```
Paint over {{ref:images:1}}, a plain 3D model of the shot, and make it a finished picture. The camera stays: every edge of the furniture, the door, the walls and the floor stays exactly where it is in {{ref:images:1}}, at the same size and the same angle, cut off by the frame at the same places. Every person stays at the same place, the same size, turned the same way; their body is a living one, not a doll. Nothing is added, moved, straightened or made whole.
{{ref:images:2}} is another shot of the same film: take from it only what things and people look like, never where they stand or the camera. <what is the very same in both: the table, the lamp, the walls, the light, Lin with her clothes>
<Who is who, by colour or place, with what each does here: hands, eyes, which way they face. {{ref:images:3}} is …>
<the film's style> No text.
```

## Hold it against the white model

Before the user sees a frame, and before any video is paid for, call `photograph_shot` with the picture as `over`: it comes back with the outlines of the white model in red. Go through them one by one. Is each person in their place, at their size next to the table and the door, facing where the white model has them face? Does each thing have its size, and is nothing there that the white model does not have? Hands, cloth and faces may leave the outline; a table edge may not. generate turns a video down whose generated frame has not been through this.

Then open the frames of the place side by side: the same door, the same drawers, the same things on the desk, the light from the same side.

When a clip is back, do the same with it, giving `over` the clip and a second of it: its beginning, its middle and its end.

## What a first frame does not tell

A model that starts from a frame never sees the white model, so what the white model settled about the movement has to reach it another way:

- Does the path, a turn or the timing matter? Then a model that takes the white-model video is the better choice, with the frame among its `images`.
- Must something end in one exact state, such as a lid lying open, a hand on the switch, someone at the door? Make that last frame too, over the still of the last moment, and give it as `end_image`. The model invents only the way between.
- Everything else stands in the prompt: from where to where, which way someone turns and how far, how quickly it is done, and how it looks when it is over. "Presses the button" can take four seconds; "presses the button once, quickly, and the hand is back on the desk within a second" cannot. Take directions and seconds from the white model instead of making them up.

## From one clip to the next

- An action seen in two shots goes into one clip when the model can cut inside a clip. Two clips play it twice, and never alike.
- When the next shot goes on from the same moment, take that moment with `take_frame` from the finished clip, not from the frame you planned: the clip has moved on from it. Then paint the next shot's still with it as the picture for the looks, hands and what they hold described as they are in it.
- A grip, a pose or an open lid at the end of one clip is the same at the start of the next. Look at both pictures beside each other before you generate.
