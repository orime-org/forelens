---
name: reference-pictures
description: How to make the pictures that keep a ForeLens film's people, things and places the same in every clip - a sheet for each person and thing that shows all it is known by, and views of each place. Use it before you make any picture of a character, a prop or a place, and before the first video of a film.
---

# Reference pictures

A video model remembers nothing from one clip to the next. Two clips show the same person in the same room only when both are made from the same pictures of that person and that room. So the pictures come first, and every clip of the film is given the same ones.

What no picture shows, the video model makes up, differently in every clip. That is the test for every picture here: **does it show everything this person, thing or place is recognised by, from every side the film will see?** You decide what that takes. The layouts and prompts below are starting points that have worked; change, add and leave out as the subject needs.

## One base picture, and what is drawn from it

Each person, place and thing has exactly one base picture. Everything else that shows them, another view, another state, the picture of a moment, is drawn from that one file, and never from a picture that was drawn from it: each copy differs a little, a copy of a copy more, and after two of them the snow on the shoulders is another one. When a picture came out wrong, go back to the base picture and draw it again from there. When size, place and shape are right and only small things are not, a lamp too many, a flame where a glow belongs, screws nobody asked for, it is mended itself, for drawing it anew brings new faults in where it was right: give it first in `images`, for a place the still of the set as well, and the base picture after it only when that shows how the wrong part should look and nothing that does not belong here, name each change and say that everything else stays as in {{ref:images:1}} to the last line. Then lay the two over each other, and for a place the still too. The newer one is not the better one for being newer: when it came out worse, put the earlier one back in use and mend that. A picture that is to take the base picture's place is mended like this as well, with `new_base` and with the old base picture left out, for as long as something major is wrong with it, four tries in all (when something severe is still wrong then, call generate once more: ForeLens asks the user by itself): everything drawn from it later takes its faults along. While all the rest still stands where it stood and looks as it did, what is left can be mended in the same way; once something else has moved or changed, go back to the picture before. The next try starts from the best one there is: painted all anew, a street loses the doors and windows that were already in their places.

How they look otherwise for a time is a state of the plan, with what changes and what stays, and the scenes and shots it holds in (`library` lists them). A state the plan has with "pictured": false, a chair drawn out, a bowl pushed along, wheel tracks that the shot itself leaves, has no picture of its own: draw none for it and give the base picture, which shows the thing alone; the words say what is different. The picture of the place is another matter: it shows its furniture where it stood when it was painted, and has to be of the set as it is now (below, "A place"). Every other is one picture per state, drawn from the base picture with `shows` and `state`: the prompt gives what changes in the words of the plan, says part by part what stays, and that all else is as in {{ref:images:1}}. When the plan says that a state is a change of another ("of"), that one's picture is the source. What is over goes back to the base picture; it needs no new one.

| | Base picture | States, each drawn from it |
|---|---|---|
| A person through their life | the age the film shows most | as a child, in old age: the shape and distance of the eyes, the bones of the face, the ears, moles and scars stay; height, proportions, skin, hair change |
| A person in the film | the everyday outfit | other clothes, hurt, wet, muddy |
| A place | as it stands when nothing has happened | the table on its side and the bowls on the floor, the broken window, after the fire |
| A thing | closed, clean, at rest | the knife out of its sheath, the blade wet with juice, the letter torn |

A state the plan does not have is not drawn: whether somebody is wet in a scene is the director's to write, since every scene after it depends on it. For a place, a state is also built in the white model of those scenes.

ForeLens holds to this. It asks for the base picture in `images`, refuses one that was drawn from it, and takes nothing further that was made from a picture no longer in use. A base picture is exchanged only for a reason (`new_base` in generate, `base` and `because` in add_to_library), and then everything made from the old one is made again. So be sure of the base picture before anything is drawn from it.

## The order

1. Call `library`: it lists who and what the film has, which pictures are there, and which are in use.
2. The characters, one generate call each, with `shows` set to the character's name. They do not wait for each other, so call for them together.
3. The places, two pictures each, from the set as it is built (below), with `shows` set to the place's name.
4. The things that matter: those the story turns on, that are seen close, or that are in more than one clip. The same goes for people without a name: whoever of them is seen close or comes back is a person of the film with a picture. People who only sit or stand there together are painted into the place ("With extras in it", below); a crowd that walks through is told in the same words and number each time.
5. Look at each picture closely and hold it against the script and the style. When it is right, say so with add_to_library (`in_use`), and it goes into every clip from then on; when it is not, make it again. Nobody waits for the user here: they see every picture in ForeLens and pin a note on what they want different, and then that picture is changed and what was made from it is made again. Keeping the library in order is your work, not theirs: a picture they gave, or one that is under the wrong name, you put under the right one with add_to_library.
6. Then the states the plan has for them, and further views, each drawn from the base picture, which goes into `images`: say only what changes and that all the rest stays.

When somebody's description names a costume or hairstyle of the library by its id, `take_from_library` puts its picture into the project; give that file in `images` beside whatever else the picture is drawn from. Of a costume, say in the prompt that {{ref:images:N}} shows the clothes alone, from several sides: cut, cloth, colours and fastenings are taken from it exactly, as worn by this person, with the wear the description gives; the grey ground and the empty neck and sleeves are not. Of a hairstyle, that {{ref:images:N}} shows the hair alone on a blank display head, from the front, the side and the back: cut, length, parting, texture and how it is tied are taken from it exactly, in the colour the description gives; the grey head is not this person's, whose face, skin and build come from their own words. It is drawn in the film's style like everything else.

One picture is of one person, one thing or one place. Never put several people on one sheet: the faces come out too small to hold, and the video model takes them for one crowd. A table and its chair are two things, on two pictures: on one, the distance between them comes into every clip, and nobody can stand where the picture leaves no room.

## The style

How much of the film's style opens the prompt depends on what the picture shows:

| The picture shows | From the style |
|---|---|
| A moment of the film | All of it, word for word from your instructions, so that all the pictures belong to one film; of people, places and light only those seen in it |
| A place with nobody in it | All but what is said of people: how they are built, their faces, clothes, how they feel |
| A person or a thing on plain ground | Word for word only what says how it is made or drawn: the medium, how bodies and faces are built, materials, line, grain. Leave out every place, room, set and piece of furniture, every window and lamp and their light, colours that belong to no part of this person or thing, what is far or near, and the camera |

The same goes for every word of a prompt: name only what is to be seen in this picture. What happened before or comes next, who stands outside the frame, what else there is in the scene, colours of the white model as if they were the thing's own, sizes to be drawn as marks: leave them out. Somebody who did not write it reads the prompt for this before it is sent.

Whatever the style names is painted, whatever is said about the ground further down: with "a miniature set of an office" in it, a person who was to stand on plain grey stood in an office with a sofa; with the office gone and only "warm window light and a lamp" left, the window's light and a lamp were still there every time. Such a picture is of no use: what stands behind somebody on their base picture comes into every clip.

End the prompt of a person or thing with the ground, as the whole picture's: "The whole picture, from the left edge to the right and from top to bottom, is one empty pale grey ground, the floor running into it without an edge; all the views stand before this one ground. Soft even light." Open the picture when it is there: anything seen behind or beside them but that ground, a sofa, a window, a beam of light, a line down the middle, and it is made again from corrected words, not put in use.

A picture the user gave of the person, thing or place always goes into `images` of an edit model, with "keep the face, hair and glasses of {{ref:images:1}}" or what else it settles.

## The words settle it

What the prompt leaves open, the model fills in by itself, and differently every time. So before you write, see the finished picture in your mind, and write down everything in it that matters: read your prompt back and ask of each part "could this come out another way that I would not accept?" Where it could, the words are not exact enough yet. Say what is seen, in plain words and where it is; a feeling alone ("tired", "elegant") leaves the body to chance, and a body without one is given any mood the model likes.

A body needs the most words, since "she sits, tired" can be drawn in a hundred ways. Go through it, and say what matters for this moment:

- First of all the one thing the picture is about, with its direction, in the first sentence: "Seen from behind, she looks back over her right shoulder; her face is on the right side of her head as the picture shows it, her nose points to the right edge of the picture". The model settles the whole body by what it reads first: "she stops and looks back", with the right shoulder named only further down, came out over the left one as often as not.
- Then why, and at which instant of it: "someone has just called her name: she has stopped in mid-step".
- Where the camera is: from which side of her, how high, how much of her is in the picture.
- What carries the weight: which foot, the seat, the forearms on the thighs.
- The feet and legs: how far apart, which is in front, which way they point, heels up or down, knees straight or bent.
- The hips, the back and the shoulders: which way each faces, bent, rounded, dropped, raised.
- Each arm by itself: where the upper arm goes, how far the elbow is bent, where the forearm rests.
- Each hand: what it touches or holds and how, which way the palm faces, whether the fingers are spread, curled or limp.
- The head and the eyes: tipped or turned to which side and how far, and what exactly the eyes are on, or that they are not on the camera.
- What they feel, how strongly, and what shows it: brow, lids, mouth, jaw, shoulders, breath. Everyone in a picture feels something, calm is one: "calm, brow smooth, lips closed without pressing, the look steady". For a moment of the film it is what the shot's `acting` says (.forelens/records.json); give the same words to `feelings` of generate.

"Both hands open in front of her knees" comes out as two stiff hands held out flat. "Each forearm lies along its own thigh; from the knees on the wrists have gone limp and both hands hang between her knees, backs outward, fingers pointing to the floor, slightly curled" comes out as a tired person.

- Every turn, look, lean, step and reach goes one of several ways. Go through your verbs, and give each its direction: to which side, over which shoulder, with which hand or foot, towards what, how far. A verb without one is left to chance.
- Models mix up left and right. Say both the person's own side and the side of the picture: "her right arm, at the right of the picture", "the foot at the left edge of the picture".
- A head turns no further than the shoulder; to look behind, the shoulders and hips turn too. Describe only what a body can do.
- Name only what is to be seen. A shelf "outside the picture" leaves a shadow of a shelf in it. What looks like a label is painted as one: no colour codes, degrees Kelvin, ids or names in brackets.
- Say "one single picture of one moment" when you describe someone from more than one side, or you may get two pictures in one.

## A character

First list what this character is recognised by, from the script, the plan and what the user said: face, build, hair, clothes, and whatever is theirs alone. Then plan one picture that shows each of these clearly:

- What is only seen from one side needs that side: a pattern shaved into the back of the head, a braid, a tattoo between the shoulders, a tail, a scar on the left cheek. Add the head from the side and from behind, or the side the mark is on.
- What sticks out of a thing points otherwise from each side: a lever straight out of a wall points left from one side, right from the other, and nearly nowhere from the front. Draw it from the side the shot films it from; look that up in the white model, not on another picture.
- What is small, or hidden most of the time, needs a close-up of its own on the same picture: a gold tooth with the lips open, a ring, an eye of another colour, an embroidered badge, the lining of a coat.
- What the hands change back and forth within a scene, glasses on and off, a hood up and down, is on the base picture both ways, and so are the few expressions the story lives on. What stays changed for a time is a state.
- What lies on them for a time (snow, rain, mud, blood, a tear) belongs to how they look, like a button: settle once where it is, how far it goes and how thick, side by side with each piece of clothing ("a patch of snow a hand wide and a finger thick on the top of each shoulder, a thin line along the front edge of the cap's peak, none on the crown, the sleeves or the front"), write that into what the character is in the plan, and give the same words to every picture. Every view on the picture shows exactly that: the bodies, the large heads, the back. What only changes with time (it melts, it is brushed off) is another state, with a picture of its own, and the shot in which it changes says so.
- Age: image models like people young and smooth, and a woman of sixty comes back as one of forty with grey hair. Give the age in years and what the years have done to this face: where the skin has folded or sunk, the lids, the neck, the hands. When the picture is there, cover the hair and guess the age again.
- Someone plain needs none of this: the outfit from three sides and one large face are enough.

All of it goes on one picture, so that every clip gets the whole person. Give the room to what matters most, and keep every part large enough to read. 16:9, 2k, a text-to-image model, or an edit model when there is a picture to go by. A prompt that works, with the parts in angle brackets yours to plan:

```
Character reference sheet of one single person. <of the film's style, how people are made or drawn>
Wide picture, <how many> parts with clear space between them, all before one empty pale ground that fills the whole picture.
Left: the same outfit on the same body three times side by side at the same height, from the front, from the right side and from the back, full length from the collar down to the shoes, standing upright with arms relaxed and empty hands. No head and no neck in these three: the outfit ends at its collar like an invisible mannequin.
Right: the head of this one person, large, <from the front looking straight at the viewer, calm, brow smooth, lips closed without pressing; and, at the same size in a row, each other side that matters: in exact profile from the right; from directly behind, showing the back of the head and no face>.
<One line for each close-up: where it is, what is cropped, what it shows: "Right, lower: one close-up of the mouth alone, cropped from under the nose to the chin, lips open in a grin: the upper left canine is solid gold, all other teeth are natural.">
The person: <age, where their family comes from, build, face, hair, glasses, marks, each with its side and place>. The outfit: <every piece, its colour and cloth>.
Soft even light. No text, no labels, no frame, no other people, nothing held in the hands.
```

The bodies have no heads so that they are not taken for more people, and the heads beside them are all the same person at the same size. A creature, a robot or anyone whose head and body are one is shown whole from each side instead; say how many legs, wings and arms it has and how it stands, or it gets others in the next clip and rises like a person. What a person carries is a thing with a sheet of its own; what they wear on the body through a clip, a rucksack, a delivery box, is on the figure's back in this picture as well, or in one made from it for those scenes. Give the picture of that thing which shows the sides that will be seen on them: from a narrow side alone the back comes out narrow as well, whatever size the words name. Another outfit in a later scene is a state.

When the base picture itself has to be another, for a bag that was missing in it, edit that picture and no other, say in `new_base` what is wrong with the old one, what is added and that all else stays; the picture the user chose on a card, which shows how they want it, goes into `images` beside it as it is, with words for what to take from it; and hold the two side by side, view by view: cap, both shoulders, sleeves, back, shoes, and what lies on each. What was made from the old one is listed when the new one is put in use, and is made again.

In the video's prompt, say where on the picture each mark is that the shot shows: "the pattern on her nape and her gold tooth from the heads and the close-up on the right".

## A thing

The same question: which sides, states and details does the film show? Go through every shot it is in, in the white model: each side that is turned to a camera, also while it is carried, turned round or put down, is on its picture, at the same scale as the others and in its true proportions. The picture of a state shows as many sides as the shots in that state see: a flat pack drawn for a state only from its narrow side was right for as long as the camera stood beside the wearer, and came back as a narrow box when it stood behind. A letter needs both sides and what is written on it; a box that opens needs its inside; a watch seen close needs its dial. A thing that is taken hold of shows each part a hand takes, on the side it is on: a door is shown from both sides, with the grip there is on each, of the kind the white model has. It stands alone on the plain ground, also when it is drawn by code: a door in its frame without the wall, the lamp and the street around it, since whatever else is in the picture comes into the clip with it. What moves in the film is drawn at rest, a door shut, a lid down, seen straight on from each side: this picture settles only what it looks like, and the white-model video which way and how far it opens. Drawn half open from two sides, the same door opens one way in one view and the other way in the next, and every clip is then given a door that contradicts the white model. One picture settles a thing for every clip it is in; two of the same thing that differ in a grip, a bell or a frame are never given together, and when a second one is needed it is drawn from the base picture. A thing that is also seen in the picture of its place, a door, a lamp, a table, is drawn from that picture: cut the part with the thing out of it, say what it was cut from (add_to_library, `cut_from`), and give that part in `images`, since the whole picture brings the room along; beside it the still of the set, and say that this one thing is taken from it alone, in the sizes the white model has. The older picture of the thing that this one replaces stays out: given with it, one side can come out as the old door. Say for both sides of a thing what each part is made of and how wide it is, and that they are the same one. Drawn from words, it comes out as another door than the one in the room.

```
Prop reference sheet of one single <thing>. <of the film's style, how things are made or drawn>
The same <thing> shown side by side at the same scale, all before one empty pale ground that fills the whole picture: <its front, its side, its back; a close-up of each detail that matters>.
<size in centimetres, material, colour, wear>. Soft even light, no hands, no other objects, no text.
```

## A place

The set is built and dressed first: the pictures are painted over it, so that doors, windows and furniture stand where the white model has them. They are painted over the black-and-white stills of `photograph_set` and `photograph_shot`, never over a frame of the white-model video: of its blue box, its cyan mat, its red door some stay in the picture, the more so when the prompt names them. Say what each thing is by where it is: "the block at the back of the table is a white bowl of noodles, the thin strip before it a pair of dark wooden chopsticks".

1. `photograph_set` gives two stills of the set from high in the two corners that see the most: a table looks like a table, and what has no such look is a plain shape. Open both. When something hides the place or it sits small in the picture, take them again with `views`: stand inside the place, about 2.5 m high, and look across it. Two views that look towards each other are worth more than two alike: each shows what is behind the camera of the other, and together they show every wall, so that a shot and the shot turned round from it are both covered; a place with corners neither shows, or seen close at one spot, gets a further view made the same way as the second.
2. First view: an edit model with `images: [the first still]`:

```
Turn {{ref:images:1}}, a rough 3D model of <the place> seen from inside, into a finished picture from exactly the same viewpoint and framing. <the film's style>
Keep every object exactly where it is, at the same size and turned the same way, and add no furniture: <each thing in it and what it is in the film: material, colour, wear>. Nothing stays grey or a plain block.
The room is closed: walls, floor and ceiling fill the whole picture, nothing is cut away; where the model has no wall, there is <the wall or ceiling that belongs there and what is on it>. <materials, colours, wear, light from your instructions>. Every wall and corner is clearly seen. No people, no text.
```

3. Second view, only once the first is done, so both are one and the same room: `images: [the first view, the second still]`:

```
{{ref:images:1}} is <the place>. Show this same place, with its walls, floor, furniture, materials and light unchanged, from the viewpoint and framing of {{ref:images:2}}, a rough 3D model of it seen from another corner: it settles only where everything stands and how large it is, and none of its greys and plain blocks is to be seen. <each thing in it, looking as in {{ref:images:1}}>.
The model leaves out walls and the ceiling; the finished room has them all: <what stands on each side seen here>. Walls, floor and ceiling fill the whole picture to its edges, no blank paper, and every door stands in its wall. <the film's style> No people, no text.
```

A place outdoors is made the same way; say what is far off in place of walls and ceiling. When the set changes, a wall moved, a house added, a camera that now sees another side, the picture of the place is made again before the next clip: an old one brings the old place back, however it is cropped. When only furniture stands elsewhere, in this scene or from now on, the base picture stays and a view is drawn from it: `photograph_set` again, the still that sees what the clip sees, the base picture in `images` for what everything looks like, `shows` the place, put in use; the clip is given that view in place of the base picture. A clip with a wide shot, one that shows about as much of the place as its picture does, needs the view from that very shot, since a clip that was given one from higher up comes back filmed from higher up; so does a shot whose camera goes along with somebody or moves while its lens changes, from its first frame: take the still with `photograph_shot`, everybody and what they carry in `without`, and paint it from the base picture. What an earlier scene left on the ground, footprints, a wheel track, is drawn into it, as on the last frame of that scene. ForeLens knows from each still where the furniture stood, and turns down a picture of the place that has it elsewhere. The same place at another hour of the day or in other weather, night, dusk, snow on the ground, wet after the rain, is a state of it with a picture of its own, drawn from the base picture, which says what stays: walls, doors and things, each where it was. An inside needs one too when a window or an open door is seen. Told only in words, it did not come: beside a picture of the lane at dusk the last shot of a film, deep night after the rain, stayed at dusk, and so did the window of a room twice. What changes within a clip, a lamp that is lit, a cloud that passes, is told in the prompt.

### With extras in it

People who only fill the room, a jury, the guests at the other tables, have no pictures of their own: each would take one of the few looks a clip can hold. They are painted into the place, as the state the plan has for that scene ("the court in session"). The base picture stays empty, or they would sit there in every other scene as well.

1. `photograph_set` with `extras`: the same stills, with the extras where the white model has them.
2. An edit model with the base picture first and that still second, `shows` the place, `state` the one they are in. The place is as in the first; "the plain figures in {{ref:images:2}} are people of this place, each where it is and as large": then one after the other, from left to right and row by row, who it is, in the words of the plan. Give the number twice, "seven people, three in front and four behind, no other".
3. Count them in the picture, and hold each against the plan, before you put it in use.

The other side of the place, and the view for a wide shot, are made the same way: `photograph_shot` with the characters in `without` and the extras left in, and the first picture of this state in `images`, so that they are the same people from there. Seen from the other end they sit the other way round: `photograph_shot` names them from left to right, and the words say in that order who is who, and what is on each wall from there: a clock that was behind the camera comes onto the wrong wall when nobody says. A shot that sees none of them takes the view of the place without them.

In the words of a clip they are one group: "the seven jurors on the two benches at the right, as in {{ref:images:3}}, sit and listen, and none of them gets up".

## Then the register

"The same room" is only worth something piece by piece. Of each place and thing whose base picture is in use, enter with `register` every piece that a clip will show well: the walls and the floor, each piece of furniture, each thing that is handled.

- **Its looks**, read off the finished picture and never off the white model: the colour by name and how dark or light, the material, the size in metres.
- **A picture of it alone.** Give its `box` on the base picture and ForeLens cuts it out. Take it from the picture that shows it nearest and with the least before it, and leave a narrow margin, so that no neighbour comes along.
- **Every state the plan has of it**, each from the picture of that state: a lamp that is lit, a chair on its side.
- **Extras** as one piece under their name on the list: its `box` holds all of them, on the picture of the state they are in, and its colour is what they wear, from left to right.
- **The place as a whole**: where its light comes from and what it is like, and the quiet it has when nobody speaks, in the few words every prompt of a clip there uses again.

ForeLens submits no clip in which something is clearly seen that is not registered. When a base picture changes, the pieces cut from it are entered again. What the register says is what the words of a clip say: `library` prints it.

## One moment of a shot

Most clips made from the white model need no pictures of their moments: the white model has where everything is, the base pictures what it looks like, and every picture more is one more that can say something else. Draw a moment before the clip where the shot turns on something that neither of them shows and words do not carry:

- **how large a small thing is beside another**: a photo that has to fit into the lid of a watch came out larger than the watch in four clips, whatever the words said of centimetres;
- **the feeling a near face ends in**, when it is another than the one it begins with, above all one that lets go: brows that ease came back drawn tighter three times from words alone;
- **the hands and the thing at the moment that counts**: which way it is turned, what is in which hand, something worn that is pushed up or off.

One picture for each such moment, two at the most for a shot. The prompt says from which second on each of them holds and what to take from it. With two, everything seen in both is the same in both, down to the tools on the table: an awl in the one and tweezers in the other gave a clip in which the awl turned into tweezers. In a shot that had come back four times, two such pictures put three faults right at once. So draw them before the second try with the same fault, not after the fourth. A picture of a moment that is itself wrong twice is left out, and the shot is told another way.

When something in the shot opens, closes, turns or is taken away, think each picture through to the other end of it before you hand it over: the hands stay where the picture has them while the thing moves. A hand that holds a watch well with its back open lay across that back when it was shut, and the clip drove the lid through the fingers. The white model shows where the moving part passes, so put the hand where it is free of that from the first frame to the last, and say in the prompt where it is.

 Such a picture is made by an edit model that paints over the still of that shot (`photograph_shot`), which settles who and what stands where and how large; the sheets of the people and things in it, and a finished picture of the place, go into `images` after it. How, and how it is held against the white model afterwards, is in the ways-to-generate skill, under "A clip from a first frame". Say in the prompt which picture gives what. Cutting people out of other pictures and pasting them in, or drawing a lifelike person with code, gives bodies that cannot be: that is never a way to make it.

Describe each body part by part, as above. The white model settles only where someone stands and how large they are: say that its pillars are not a pose. A picture of a pose is followed with its mistakes, so give one only when the user has given it, with "take only the pose of {{ref:images:n}}, nothing of its looks", and let the words settle what is stiff or wrong in it.

## Look before you hand it over

The report of a picture says what somebody who did not make it found wrong in it. Open it and look yourself at each place they name. For something severe or major make it again before a clip is made from it: what it shows comes into every clip made from it, whatever their words say. That holds for another face or another door, and as much for light: a lamp drawn too strong, or a warm glow far out over the snow, is there again in each clip whose words ask for a small one. For something major once is enough; then go on, and say what is left. A view of a place painted over the same still ends there too: a shadow drawn too hard, a cloth a hand's breadth off or a bell hung too low is no reason for a third, since the white model tells the clip where everything is and the base pictures what it looks like. The newest is not always the best: hold every view you have beside the base picture and take the one whose lamp, walls, door and furniture are the same ones; where a bowl or a cloth stands can be said in words, another lamp cannot be talked away. What is minor waits. Only where the camera stands and where people are comes from the white model and not from this picture.

Open each picture when it comes back and hold it against your list: everything the person is recognised by is there and right, on the right side; every head is the same person, the bodies wear the same clothes; every neck, shoulder, elbow and hand could be a real person's; the furniture where the set has it; a thing as wide, high and deep as in the white model, or the white model is brought in line with it and the scene checked again, since a bag drawn as a box finds no room where a flat one did; both views one room; no blank edge around a place, since the video model films that too. What is wrong you say in your reply, with the change you would make.

## Then the video

Every clip's `images` hold the base picture of each person, place and thing seen in it, or that of the state they are in there, always the same files, each named in the prompt; further views of the place go beside it. When somebody changes within the clip, both pictures go in, and the prompt says from which second on the second one holds. They go with the white-model video into the one model that takes both; the ways-to-generate skill has the steps.
