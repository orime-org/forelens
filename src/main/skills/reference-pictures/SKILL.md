---
name: reference-pictures
description: How to make the pictures that keep a ForeLens film's people, things and places the same in every clip - one character sheet a person, one sheet a thing, two views of each place. Use it before you make any picture of a character, a prop or a place, and before the first video of a film.
---

# Reference pictures

A video model remembers nothing from one clip to the next. Two clips show the same person in the same room only when both are made from the same pictures of that person and that room. So the pictures come first, the user agrees to them, and every clip of the film is given the same ones.

## The order

1. Call `library`: it lists who and what the film has, which pictures are there, and which the user has agreed to.
2. The characters, one generate call each, with `shows` set to the character's name. They do not wait for each other, so offer them together.
3. The places, two pictures each, from the set as it is built (below), with `shows` set to the place's name.
4. The things that matter: those the story turns on, that are seen close, or that are in more than one clip.
5. End your reply: the pictures are in the asset library, and the user chooses "use this one" there or says what to change. When they tell you in the chat that a picture is right, call add_to_library with `agreed`.
6. Changing one: an edit model with the picture itself in `images`, saying only what changes and that all the rest stays.

One picture is of one person, one thing or one place. Never put several people on one sheet: the faces come out too small to hold, and the video model takes them for one crowd.

## The style

Open every prompt with the film's style, word for word from your instructions, so all the pictures belong to one film.

A picture the user gave of the person, thing or place always goes into `images` of an edit model, with "keep the face, hair and glasses of {{ref:images:1}}" or what else it settles.

## A character

16:9, 2k, a text-to-image model, or an edit model when there is a picture to go by. Fill in and keep the rest as it is:

```
Character reference sheet of one single person. <the film's style>
Wide picture on a plain pale background, two parts with clear space between them.
Left two thirds: the same outfit on the same body three times side by side at the same height, from the front, from the right side and from the back, full length from the collar down to the shoes, standing upright with arms relaxed and empty hands. No head and no neck in these three: the outfit ends at its collar like an invisible mannequin.
Right third: one large portrait of the person's head and bare neck, looking straight at the viewer, calm neutral expression, filling the height of the picture.
The person: <age, build, face, hair, glasses, marks>. The outfit: <every piece, its colour and cloth>.
Soft even light. No text, no labels, no frame, no other people, no other heads, nothing held in the hands.
```

The bodies have no heads so that the one large face is the only face. What a person carries is a thing with a sheet of its own. Another outfit in a later scene is another picture: make it from the first with an edit model.

## A thing

```
Prop reference sheet of one single <thing>. <the film's style>
The same <thing> shown side by side at the same scale on a plain pale background: <its front, its side, its back; opened and closed when it opens in the film>.
<size in centimetres, material, colour, wear>. Soft even light, no hands, no other objects, no text.
```

## A place

The set is built and dressed first: the pictures are painted over it, so that doors, windows and furniture stand where the white model has them.

1. `photograph_set` gives two grey stills from high in the two corners that see the most, and says what each coloured box is. Open both. When something hides the place or it sits small in the picture, take them again with `views`: stand inside the place, about 2.5 m high, and look across it. Two views that show different walls are worth more than two alike.
2. First view: an edit model with `images: [set-1.jpg]`:

```
Turn {{ref:images:1}}, a grey 3D model of <the place> seen from inside, into a finished picture from exactly the same viewpoint and framing. <the film's style>
Keep every object exactly where it is, at the same size and turned the same way, and add no furniture: <each box by its colour and what it is>.
The room is closed: walls, floor and ceiling fill the whole picture, nothing is cut away; where the model is plain light grey with no wall, there is <the wall or ceiling that belongs there and what is on it>. <materials, colours, wear, light from your instructions>. Every wall and corner is clearly seen. No people, no text.
```

3. Second view, only once the first is done, so both are one and the same room: `images: [the first view, set-2.jpg]`:

```
{{ref:images:1}} is <the place>. Show this same place, with its walls, floor, furniture, materials and light unchanged, from the viewpoint and framing of {{ref:images:2}}, a grey 3D model of it seen from another corner. <each box by its colour and what it is>.
The model leaves out walls and the ceiling; the finished room has them all: <what stands on each side seen here>. Walls, floor and ceiling fill the whole picture to its edges, no blank paper, and every door stands in its wall. <the film's style> No people, no text.
```

A place outdoors is made the same way; say what is far off in place of walls and ceiling. A scene at another time of day in the same place gets its light from the video's prompt, not from new pictures.

## Look before you hand it over

Open each picture when it comes back: one person, one face, three bodies in the same clothes; the furniture where the set has it; both views one room; no blank edge around a place, since the video model films that too. What is wrong you say in your reply, with the change you would make.

## Then the video

Every clip's `images` hold the agreed picture of each person, place (both views) and thing seen in it, always the same files, each named in the prompt. Use a model that takes several `images`; one that takes only a first frame or words cannot keep people the same across clips. When the user asks for such a model by name, tell them so and offer one that can.
