---
name: storyboard
description: How to decide the shots of a scene in a ForeLens film - why each shot is there, where the camera stands, how close it is, how shots join and how long they last. Use it before you write a scene's shots in the film's plan, before you place cameras and cut a previz, when the user names a director or film they want it to be like or gives a video to go by, and when they say a scene feels flat, confusing, slow or rushed.
---

# Storyboard

A shot is there because the viewer needs something at that moment: to know, to feel, to find their way, to be surprised. You cut when they need something this shot cannot give. The rest is judgement, and it is yours: no scene has a set number of shots or a standard order of them.

## One way of looking

A film has a way of looking at its people, and it shows in habits. Settle three or four before the shots of its first scene, each with its reason in this story: how near the camera comes to someone and when it may, whether it goes with them, waits for them or watches, how long it stays and what makes it leave, what the light does as things get tighter, when there is music and what sends it away; and one thing this film never does. Tell them to the user with the plan, in plain sentences, and write each shot by them. The turn is where a habit is broken: a camera that has kept its distance for the whole film and now comes near needs no other means.

Then every choice can answer **why now**: why nearer at this line and not the one before, why so far off with a long lens, why the light goes here. "Because now he knows" is an answer; "it looks good" is none, and the plainer shot takes its place.

When the user names a director or a film, find out what they love in it, look up how it is done, and turn it into such habits: how it treats people, space, time and sound, not its costumes and colours. Say too what it is not, so that nobody takes it for its nearest neighbour: a camera that trembles beside someone who cannot decide is another film than one that runs after someone who wants something. Of two names one leads, and the other gives a single thing. The name itself goes into no prompt.

## When the user gives a film to go by

A video with "shoot it like this" is about how it is shot. Take it apart with `take_apart`, look at every sheet and `listen` to it, then write its page. Read it for habits, not for a pattern to trace: which size it opens on and which it keeps for the turn, when its camera moves and what makes it, whether it cuts on a movement, a look or a sound, how the lengths tighten and where one is held, what the music does at the cuts. `take_apart` measures whether the cuts go by the beat; where they do, their film needs its music before its lengths are settled, and where they do not, look for the movement, look or word each cut waits for. Say on the page which of them the user's story takes over, and which not, since they served another story.

Tell apart what moves. A camera that stands while people cross the picture, one that goes with them and a still picture pushed in look alike in a list of shots and are three ways of filming; take over the one it is. How a shot was made decides what makes it here: people and places are generated, letters, charts and shapes are drawn with `render_shot`, and what was laid over the picture afterwards belongs to the edit and not into a prompt.

Then write the shots of their film by those habits, and say with each which one it follows. Where they want it shot for shot, keep the order of the sizes, the lengths and the moves, and find for each shot what in their own story it is there for; one that finds nothing goes, and say so. A move that was only measured is described anew, by what causes it here.

The film's people, places, costumes, words and music are somebody's work: none of them goes into the plan, a picture or a prompt, and neither does its name. When what they want is that very scene rebuilt from footage of their own, that is another task; say so and ask.

## Before any camera

- **Where does the scene turn?** Find the one moment that changes it. The shots before build up to it, and it gets what no other shot has: the closest, the widest, the longest, the first still one, whatever sets it apart.
- **Whose scene is it?** We see most of it with one person: near them, at the height of their eyes, knowing what they know. That can pass to someone else at the turn.
- **Stage it first.** Who comes nearer, who turns away, who stands while the other sits, what is between them. Begin with where everyone is at the turn and work back to how they came to be there. Whoever crosses the room does it for a reason of their own, never to show the room. A distance that shrinks or grows between two people is itself what happens. Hands that are busy with something tell more than idle ones, and when they stop, everyone sees that something was said. When people move well in the space, one shot can hold several beats, and you need fewer.
- **Who else is there?** Say it for every scene: nobody, people far off who are only movement, or people near enough to be looked at. Unsaid, a street comes out empty in one clip and full in the next. Those who are near each do something of their own, are counted, and are in the white model; what happens reaches them one after the other, never all at once, and only one at a time does something that draws the eye.

## Choosing a shot

Ask what must be seen, how close we should be to this person now, and what they are up against. Then:

- **Size** is how much of the world is let in. Wide: a person in their place, alone, small, free. Close: what a face or a hand gives away. A small thing the story turns on (a letter, a ring, a name) needs a shot in which it can be read. Words a viewer has to read are drawn by code in that shot, since a video model garbles them; in every other shot they are turned away or too small, or the thing is bare, and the shot says so: whatever ordinarily carries writing, a shop sign, a poster, a number plate, a screen, gets letters nobody can read when nothing is said of it.
- **Height and angle** say how we stand to someone: at their eyes we are their equal, from below they are more than we are, from above less. What each place says is told below.
- **Distance and lens.** Near with a short focal length puts us in the room and stretches the space. Far with a long one watches, and presses things together.
- **What is in front, behind and left empty.** A doorway, a window, a back in the foreground, the empty chair can say what no line does. Emptiness is chosen: a wide shot is as wide as what it has to show, and a third of blank sky or wall with a roof cut to a line shows nothing. Go nearer, or give it what it needs to be read: the whole edge of the roof, clouds, the lamps of the street.
- **A touch is filmed from the side the hand is on.** Who opens a door is seen from where they stand, or from the other side only once it is open: the cut falls before the hand is on it or after, and the opening itself is told by the bell, the light, the shoulder in the gap. A camera across the door from the hand sees wood, not a hand, and a video model that has to show the hand puts it through the door.
- **Movement** has a cause: someone moves, something is found, a feeling closes in. Ask it of every shot, since a film whose camera never stirs has left out one of the things it can say; the clip follows whatever move the white model has, a dolly zoom included, so choose by what it says and not by what seems safe. It begins on one picture and ends on another that means more. Everything else stands still, and stillness is strong. **Speed is seen by what goes by near the lens**: over open water, a field or an empty road a camera at full speed seems to creep. Where a shot is to feel fast, name what passes close, reeds, posts, a rail, the ground just below, and have it in the white model. What passes covers most of the picture for less than a second; longer, and it looks as if the picture had gone black (`check_scene` measures it).
- **Steady or carried.** A camera on a tripod or a track looks on; one in somebody's hands is there with them. Where the film wants that, write it into the shot with what whoever carries it is doing (stands and holds it, walks, runs, rides, looks about), and the white model's camera gets that movement (`handheld`), taken from real cameras. The clip repeats it nearly frame by frame, so it is a choice for a stretch of the film with a reason, not a spice; and a long lens makes much of a small shake.
- **Filmed by somebody in the story.** When a stretch is to look as if one of them held up a telephone, whoever films is a person of the scene, also when nobody ever sees them: where they stand, what they want to catch, what they expect. They do not know what comes next, so they turn to it a moment after it has begun, go past it and come back, lose a face at the edge, and stop where they have seen enough or have to help. Choose one or two such slips, each with what causes it, and put them into the white model's camera with the movement of a hand, since the clip takes its camera from there; only what a white model cannot show, a focus that searches for a moment, goes into the words. Nobody acts for the lens, sentences break off, their own voice and breath are the nearest and loudest, the light is whatever is there, and the room looks lived in. They would not have cut, so it is one shot.

`shots.md`, beside this file, holds the shots ForeLens knows by name, with what each is for and how it is made. It is a store to think with, not a list to get through: know first what the viewer needs, then see whether one of them gives it better than what you had, and change it to fit. Write its name with the shot where you use one, so that whoever places the camera can start from `place_camera`, which puts it round the people as they stand in the white model.

The user sees the same shots as pictures and can pick one for a shot of the film ("film scene 1, shot 3 as over the shoulder"). Then it is theirs: write it into the plan's shot, bring the shots beside it in line (sizes, side, who looks where), and have the scene's camera placed with `place_camera` under that very id and person. If it breaks something they care about, say so with the shot made, not instead of making it.

Do not spend the closest shot early, or on everything. When all is close, nothing is.

## What a place of the camera says

Viewers have learnt from every film they ever saw how to read where a camera stands, and they read it whether it was meant or not. So decide first what they are to feel about this person at this moment, and take the place that says it:

| They are to feel | Where the camera stands | What makes it stronger, or turns it round |
|---|---|---|
| This one has the power, is a threat, is proud | Below their eyes, looking up; the sky, a ceiling or a wall over them | The other one of the two seen from above. Just under the eyes is dignity; from the floor it is menace. When we have just seen somebody small look up, it is that one's fear we are in |
| This one is weak, beaten, has done wrong, is a child among grown-ups | Above their eyes, looking down; the ground round them | The further up, the less they matter. With somebody asleep or hurt and the camera near, it is tenderness |
| We are with them, believe them, they are equals | At the height of their eyes, whether they stand, sit or lie | It is also the ground the others stand out from: after level shots one high or low one is felt at once |
| Something is wrong, they have lost their hold: fear, madness, drink, a lie | The picture leans, its horizon slopes (`roll` in the white model) | Level shots before it. Ten degrees are felt, twenty-five are seen. For a whole scene it is a mannerism |
| Fate, a pattern, a person as a dot, somebody watching who knows more | Straight down from above, or high in a corner of the room | Nobody looks up. Lines, a crowd or a shadow make the pattern |
| Alone, lost, or free | Very wide, they are small, much room left empty on the side they look to or behind them | Hold it. A grey, closed place is lonely, a wide bright one is free |
| Close to them: love, a secret, a thought | Near, a face that fills the picture, a lens of 65 mm or more, what is behind them soft | Kept for when it counts. The same nearness with a short lens crowds and distorts them: unwelcome, comic or mad |
| Shut in, pressed, no way out | A long lens that lays walls or people close on them, a tight frame with little room before their eyes, a door frame or bars round them | The frame opens when they get out |
| Something is dawning on them | Slowly nearer, while they keep still | A still camera before it. It ends on the face that knows |
| Left behind, or it is over | Slowly away from them, until what is round them shows | They do not move after us |
| Two against each other, or two who belong together | Both from the side, as large as each other, the space between them in the middle. For who leads in the talk: over the shoulder of one, whose back is large, on the other | The space gets narrower or wider. Each alone in a frame of their own: they are apart, though they sit at one table |
| They hide something, or go where we cannot follow | From behind, or the face turned away or covered by something in front | Turning round is then an event |
| Panic, a fight, being in the middle of it | Carried by hand, near, hardly keeping up | Stillness straight after it |
| Calm, order, or a judgement already passed | Still, straight on, the same on both sides | The longer it is held, the colder |

It is what places are commonly read as, to start from and not to be matched line by line. Three things decide whether it works:

- **The turn is seen in the camera.** When power passes from one to the other, so does the low place; when somebody is no longer alone, the room round them goes. Write for a scene where the camera stands to each of its people at the beginning and where at the end, and what moved it.
- **The shots beside it do half of the work.** A low shot among low shots says nothing any more. Where the whole film looks up at somebody, the one level shot is the strong one.
- **Against the custom is a choice with a reason.** The winner seen from high up, alone in a hall: he has it all and nobody to share it with. Write the reason into the shot. Without one it is a mistake, and the picture tells another story than the words: somebody who is being humbled and filmed from below looks as if they were winning.

Say in the plan's shot both, where the camera stands and what that says of the person, in one sentence: "from above his shoulder height, looking down on her: she has no answer left". Most shots of a talk are level, and that needs no reason.

## What can be filmed

A video model has seen a thousand people pour tea and hardly one set a hairspring. So for each act the story turns on, keep two things apart: **what it has to tell**, which is settled, and **how it is shown**, which is not. "He sees that it runs again" can be the wheel, or his breath held and let go and the ticking.

- **Hard for a model**: something small that turns, swings or is threaded; a thing handed over and turned round in one go; the same thing passing from one hand into the other; an act done behind glass or at the edge of a door; an expression that lets go. Look for the everyday acts that tell the same, for a sound, or for the moment just after. Where it has to be seen, give it a shot of its own, near, with that one thing in it, or put a cut between the hand that gives and the hand that has it.
- **One thing is done in a shot**, with a state it starts from and one it comes to rest in, and time to see both. A shot of six seconds with seven acts came back with most of them half done; cut down to three, each had its time. When it is too full, take acts out; do not make them faster.
- **The same fault twice means another way of showing it**, not another wording: another part of the body, another side, a cut, a sound. What the shot has to tell stays.
- **What nobody can see happen**, somebody who is gone, a thing that is suddenly another, is told by before and after, with the cut or a look away between them.

## Fights and chases

- What does each of them want here, and what are they afraid to lose? People differ in what they give up under pressure, not in the colour of their blows.
- Every move answers the one before: a balance lost, a hand that is busy, a way that is shut. Take one out: if the next could still happen unchanged, it does nothing.
- One clear picture of who is where, how far apart and where the way out is, before it gets close; then a landmark that stays in sight.
- One blow turns it, and the viewer can say why it worked this time. What it has done to a body, a coat, a wall is seen in every shot after it. That one gets the time and the closeness; the others are told in a sentence. What nobody could reach from where they stand is mended in the staging.
- **A blow does not go at one speed.** It is drawn back slowly, crosses quickly, stops hard where it lands, and the body needs time to come back from it. Give the white model those times, since the clip takes its speed from there; where all of it goes evenly, nobody sees where the force went in.
- **Whoever is hit gives from where they are hit.** A blow to the head turns the head first and moves the feet last; one to the belly folds them over it; one to the leg drops that hip. Say in one clause where it lands, which way it drives, what gives first and where they end up. A body that slides off whole was hit by nothing.
- Weight and ground are seen in hips and feet. Arms alone, shot after shot, are two people waving, so after two such shots at the most comes one that shows them down to the ground.
- When several go at one, a single one of them touches at any time. The others close in, go round, get up again or have one of their own pushed into their way: nobody stands and waits for their turn, and two blows that land together are seen as neither.
- The more they move, the less the camera does, or nobody can read it: a great move of the camera is over before the blow, or begins after it. The blow that turns it is seen from where it starts to what it does, in one shot.

## Joining shots

- The viewer has to know where people are to one another. Show the space once clearly, at the start or as the reveal, and again when it has changed.
- Keep the camera on one side of the line between two people, so that each keeps looking the same way; someone who leaves to the right comes in from the left. Cross that line where the viewer should lose their footing, with a move, or by way of a shot on the line itself. With more than two, the line runs between whoever it is about just now and the one they are dealing with, and it changes only for something the viewer sees: that one is down or gone, somebody turns to another, somebody new comes in.
- **No cut where the picture may go on; where there is one, a clearly different shot.** The first question at every join is whether it has to be there. If the next picture is the same one, or the same view pushed in, pulled back, panned or followed, it is one shot with that move inside it, from beginning to end.
- When you do cut, cut plainly: to the other end of their look (the reverse), a whole size nearer or wider (medium to close), at least thirty degrees further round, or to somebody or something else. A little nearer or to the side looks as if the camera had jerked.
- Never let a shot begin as the one before it ends, to pull back or push in from there. Each side of a cut is drawn anew by the video model, so two that should be the same never are, and the picture jumps. `check_scene` measures every cut for this, and a stretch or a join in the middle of a shot is refused.
- Cut on something: a movement that goes on across the cut, a look and then what is seen, a sound that starts before its picture. Plan a movement that goes on across a cut to be generated in one clip: made in two, the hands and what they hold do not match.
- Things that have to be noticed one after the other need their own time each; what is read at one glance can overlap.
- Think of where the eye is as the shot ends; what matters next should be close to it, or far from it on purpose.
- In a conversation the one who listens is often the one to watch. Decide for each line whose face it belongs to. They understand before the sentence is over: the face answers first, the words after it, and a hard question is met with a moment of nothing.
- The last picture of a scene and the first of the next one meet. Let them say something together: alike, opposite, or an answer.

## Time

A shot lasts until it has been read and felt. A wide one needs longer than a close one; a face that is deciding needs longer than a face that knows. Lengths that are all alike are dull. Shorten towards pressure, and hold where it hurts. Cut the scene to its length: dialogue at its spoken speed, actions at their real speed, and a moment left after what matters.

## Writing a shot down

The white model, the pictures and the clip are as good as these words and no better. Whoever builds from them cannot ask you, and what you leave open they make up. So for each shot imagine two people building it apart from each other, and write until both would build the same. Go through all that is seen and heard: where everyone and everything is, and how far from what; each body, from how it stands at the beginning to how it ends, with sides, directions, hands, what they touch and on which side of it (a thing lies or stands on what carries it, and hangs only from a hook or a strap long enough to go round, which you then give both things in their looks: a bag with two short handles goes on the seat or the floor, not "on the back of the chair"; a hand that carries something puts it down, or shifts it, before it opens a door; whoever has a pack on takes it off before leaning back in a chair, one strap after the other, and sets it down somewhere); what everyone feels and the sign that shows it; what things look like; the light; the camera; what comes first, next and last, in how many seconds; the words, the sounds, the music or none. Of every turn and look round, say towards what in the picture it goes, with the face or with the back to the camera, and what of the face this camera then sees, and try it yourself, sitting or standing as they do and with what they have on: a head that looks back over one shoulder while the hand on the other side waves is something nobody does. How a body does the rest of what everybody does, you leave to whoever plays it. What nobody would notice you leave out: exact metres, lens numbers, frames.

`write_plan` has somebody who did not write it do just that, before the user sees the plan, after judging the script and the look.

Someone else should be able to place the camera from your words without asking, and the user should see it as they read: how close, where the camera stands and which way it looks (from behind the counter, over her shoulder, at the height of the table), how it moves if it does, what happens in it from beginning to end, about how long. Put in what this shot gives that the ones beside it do not; when you cannot say it, leave the shot out.

Whatever a shot leaves changed goes on into the next: a table kicked over lies there until somebody rights it, a drawn knife stays drawn, juice stays on the blade until it is wiped. Where somebody walks or rides over snow, sand or mud their track grows behind them and is there in every later shot, and what the weather lays down lies on all that stands out there, small things too: the lever, the lamp, the saddle, less where a hand has just been. Write such a change as a state of the person, place or thing, with the shots and scenes it holds in, and the shot that ends it; with "pictured": false when only where it is or how it stands is another, and also for what a shot itself brings about and nobody could paint before it is filmed: the track of wheels, footprints, spilled soup. The words say how that looks, and a later clip takes it from the last frame of the one it came about in. What lies there already as the shot begins, snow along the top of a lever, dust on a lid, has a picture whenever the thing is seen from a medium shot or nearer: a lever that every picture showed bare came back bare twice, though the words had its snow each time.

For everyone seen or heard in it, write apart what they do and what they feel, in every shot: nobody is without a feeling, and whoever is calm, waits or only listens has theirs written too. What they do goes from the beginning of the shot to its end, with sides and directions. What they feel is what is going on in them now, how it differs from the shot before, and the one thing that gives it away. "Sad" gives nobody anything to play; "she has understood and will not let him see it: she goes on folding the cloth, slower" does. Mostly what is held back moves a viewer more than what is let out: ask of every tear, shout and embrace why it cannot be kept in any longer, and when there is no answer, let it be kept in.

Nobody feels, looks at or makes ready for what they have not yet seen, heard or been told; decide before the shot who knows first, the viewer or they, and when the viewer does, their face does not show it.

The two are not written equally fine. Where bodies and things are, how they get from place to place, and what touches and holds what is told in full: a guess there is a mistake. What a face and a body do on the spot is told by the feeling and its one sign, and left to whoever plays it. One case is different: a shot that stands on a face, near enough to be read, in which the feeling turns into another or is not what the words say. Nothing else tells the viewer then, so write what brow, eyes and mouth do, only where they change or go against each other, from what to what, after what, and when they let go: "he says it does not matter: his mouth goes on smiling, his brows have drawn together, and only when she has turned away does the smile come down". Second by second and for the whole face it comes out stiff there too. Do not put such a moment into a wide shot; that is what the close one is for.

## Before you show it

- Play the scene without its sound. Is it clear what happens, and who it happens to?
- Take out each shot in turn. If nothing is lost, it goes.
- Look at the sizes in a row, and at the lengths. Is there a shape, with the turn standing out?
- Would the film's first shot make someone want the second?
- Has this scene its own way of being seen, or could these shots be from any film?
