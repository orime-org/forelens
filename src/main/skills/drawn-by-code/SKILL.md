---
name: drawn-by-code
description: How to make the shots of a ForeLens film that code draws - how something works, a cutaway, a chart, a map, a screen, a title, words over a picture - so that somebody who sees them once understands them. Use it before you write the shots of a film or scene that explains something, before you write a page for render_shot, and when a drawn shot comes back crowded, cheap, too quick to read or not understood.
---

# Drawn by code

Code draws exactly what it is told, at no cost and as often as you like. So nothing in such a shot is chance, and whatever does not help is there because somebody put it there. What makes it look cheap is nearly always that things move because they can.

It is for what has to be exact: words, figures, maps, screens, parts of a machine that fit into each other, a drawn film that is flat by its style. A living person or a real place is filmed by the video model, and words over them are laid on afterwards.

## Before anything is drawn

- **What does the viewer know at the end that they did not know before?** One sentence. A film of a minute holds one such thing.
- **Where do they start from?** From something they have seen or held, with a question they would ask about it: why does the kettle sing before it boils? The strange part comes in as the answer, and at the end we are back at the kettle.
- **One example, all the way.** The same drop of water, the same letter, the same hundred coins go through every step. Three examples with a step each explain nothing.
- **Is it true?** Look up how the thing works and every figure in it before you draw, and note where you have it from. A beautiful picture of a wrong mechanism does more harm than none. What nobody gave you and you could not find is left out, or the picture says that it is an example.

## The sound comes first

Where a voice explains, it is the clock of the picture. So write it, have it recorded (the voices-and-sound skill, "A narrator"), measure when each sentence begins and ends, and set the lengths of the shots by that, before the first page is written. Then go through it and write beside each sentence which word brings which part of the picture: a thing appears on the word that names it, never before. When there is more to see or read than the words leave time for, cut words or show less; neither the voice nor the shot is stretched.

Words on the screen do not repeat what the voice says. They hold what the ear loses: a name, a figure, a unit.

A noise is for something that happens in the picture and would make one: a part that clicks home, a page that turns. Its loudest instant falls on the instant it is seen, not its first breath. A swish for everything that moves says nothing.

## One picture that grows

- Begin with the simplest picture that is true and add one part at a time, each when it is spoken of. The finished diagram shown at once is a page to be read, and nobody reads it.
- A thing turns into the next one where it can, a drop into a dot on the curve, so that the viewer keeps hold of it. When it cannot, a plain cut.
- **A rest before what matters and after it**: a third of a second in which nothing moves, then the number, the name, the turn, and then time to take it in.
- What is not spoken of now steps back, paler and still. One thing at a time is bright.

## Looking inside

1. The whole thing from outside, as people know it, long enough to be recognised.
2. It opens where the viewer can follow: a side turns to glass, a cover lifts straight off. What was taken away can still be told by its outline.
3. What is not needed goes, and one part stays as it was, so that everyone knows where up and in front are.
4. **It works.** This is what the shot is for: the parts move as they do in life, each pushed by the one before, slowly enough to see which moves which. Parts flying apart to show them, and parts at work, are two movements and never happen together.
5. It closes, and works once more from outside. Now they know why.

Parts that touch in life touch here: a rod reaches both its joints at every moment, so its length is worked out from them. What is drawn larger, thicker or slower than it is, so that it can be seen, is said in the picture or by the voice.

## Figures, charts, maps

- All figures of the film stand in one file, and every page reads them from there; so the bar, the label beside it and the voice agree, rounded the same way.
- First the axes with their units, then what to compare with, then the figures themselves, then the one remark they are there for. While something is compared, neither the zero line nor the scale moves.
- Bars begin at zero, or everybody sees that they do not. A difference that is small in life looks small.
- One line or bar has the colour, the others are grey, and its name stands at it, not in a list of colours at the side.
- Where the figures come from stands small in the picture, for as long as they do.
- A map is stored in the project first, as a picture or as outlines, since nothing is loaded from the network while a shot is drawn. Look up that you may use it, and whether its maker has to be named.

An arrow says that one thing drives, causes or goes to another. Where two things only belong together, a plain line. Both begin and end at the things themselves and go along when these move.

## Words and labels

- A label sits at its thing, comes with it, and is worked out through the same camera, so that it stays on the thing when that turns.
- What is to be read stands still from the moment it has arrived. `render_shot` says which words are gone too soon, which lie over each other and which run out of the picture; it knows them only when they are text of the page, so write words as elements over a canvas, not into it.
- Film for telephones: look at one moment at the size of a hand. What cannot be read there is too small. When the film goes to a platform that lays its own buttons and words over the picture, ask the user which one and keep clear of the places it covers.

## Movement

- **Everything between coming and going does something**: it counts, grows, points, gives way to the next. What only sways, breathes or drifts so that the picture is not still is left out; a still picture is better.
- What arrives slows down long before it stands; what leaves is gone in half that time. Several things come one a little after the other, neither in one block nor waiting for each other. Everything at the same speed over the same time is what looks made by a machine.
- **What has weight shows it.** It sinks or draws back a little before it goes, travels in a curve, is pressed flat only while it touches and is itself again after; what hangs on it starts later and stops later. Something heavy takes long to get going and to stop, something light flutters to rest. Settle the few positions that matter first and look at them as still pictures: what cannot be told from them no movement will tell. Blur, sparks and sound come last, on a movement that already works without them.
- **What walks, rolls or rides goes by the way it has made and not by the clock.** A wheel turns by the distance covered; a foot that is down stays on its spot of the ground until it lifts. Legs that swing by the clock slide, the more so when the speed changes.
- What gets further than its own width from one frame to the next is seen as several things and not as one that is fast. In a shot that is to look filmed, `render_shot` blurs it with `motion_blur`; in a flat style stretch it along its way, draw a few faint ones between the two places, or slow it down; only a style of held drawings leaves it sharp.
- **The eye goes to whatever moves.** So while something is to be read or understood nothing else moves, and the next thing begins close to where the eye is, or something leads it there first. You know what is coming; the viewer needs the time to find it, to understand it, and a moment more.
- **The camera moves to show something it could not see before**: into the part, round to the back, up to see how large it is. Circling a thing says nothing about it.
- **Over a cut the movement goes on**: what leaves to the left at some speed is followed by what comes from the right at that speed, along the same line. Two shots that move against each other read as a jolt.
- **Few ways of changing over**: two or three for the whole film, each with its meaning (another place, another time, a blow), and a plain cut for all the rest.

## Writing the page

Every picture is worked out from `at` alone, as if no other had been drawn. What has a history, falling grains, water, a swarm, is worked out once while the page loads, for the whole shot, and only looked up for each frame; whatever is scattered by chance is scattered then too, or it dances from frame to frame. Give each thing its own chance, worked out from its number: with one row of chances for all, one grain more moves all the others, and to mend one moment changes the whole shot. What several shots share, the colours, how things arrive and leave, a figure that comes back, stands in one file that each page loads, as the figures do. A shape that depends on where two others are is computed from them in every frame.

Three dimensions need a light with a direction, a softer one from the other side, a shadow where a thing stands on something, and a surface that is neither mirror nor plastic. Then it stands in a room and not in a program.

With `motion_blur` a page is asked for moments between two frames as well. Work out everything that moves from `at.seconds`, `at.camera` and `at.things`, and what was worked out beforehand for each frame from the two frames beside that second; what follows `at.frame` stays sharp beside what is blurred. Words that come in fast are blurred too: let them arrive before they are to be read.

## When a three-dimensional shot still looks like a program

First what you can see for yourself: one light that leads, shadows that touch what casts them, no surface of one even colour, far things paler than near ones. When that is done and the picture is still poor beside what the film wants, `paint_target` has a model repaint the picture as it is now, and you work the page towards that.

- **From the picture of now, never from words alone.** Only what is painted over your own picture has your camera and your things, so that what differs is light, surface and air, which you can change.
- **Name the differences before you touch the page**, the largest first. Nearly always it is how dark the dark is allowed to be, how soft the shadow is at its edge, and that real surfaces are rough in some places and worn in others.
- Look at the two side by side after every change, at the same second.
- **Two targets at most.** When the same gap is there a second time, turning the same knobs will not close it: take another way to do it, a light with an area in place of a point, a real texture in place of a colour, a shape with worn edges in place of a clean box.
- The target never comes into the film. What the viewer sees is drawn whole by the page.

## Words over the picture

Subtitles of what is spoken are never drawn on the page: ForeLens lays them over the film itself, in time with the voices, and the user chooses at the export whether they are in the picture (`subtitles` breaks them otherwise or writes a second language). They stand at the bottom of the picture, so keep that part clear of words and of what matters.

## Look at it as a stranger

You know what you meant, so look at the sheet of moments in this order:

- Cover the words. Is it still clear what happens?
- Say of each thing what a stranger would take it for. One that needs you to explain it is drawn wrong.
- Look at two or three pictures right after one another where something moves fast or changes over, and at both sides of every cut.
- Is there a moment where nothing is learnt? It goes. Is there one with two new things? Give each its own.
