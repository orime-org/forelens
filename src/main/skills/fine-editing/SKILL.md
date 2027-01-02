---
name: fine-editing
description: The last stage of a ForeLens film, after the user has agreed to the whole of it - asking whether it goes on into an editing program, exporting it for the one they use, opening it there and editing it. Use it when the user has agreed to the whole film, and whenever they want it, or a scene of it, in 剪映, CapCut, Premiere, DaVinci Resolve, Final Cut Pro or another editing program, or want something changed there.
---

# Fine editing

ForeLens makes the pictures, the sound and the cut. What an editing program is for comes after that: transitions, titles and lettering, effects, colour, the last frames of a cut, a shorter version, another opening. It is a stage of its own and the user's choice, since many films are finished without it.

## From the film to the program

1. **Say that it can be done.** Once the user has agreed to the whole film, tell them what there still is and ask on one card (`ask_user`): the full size, fine editing, the full size and then editing, or to leave it as it is, with what this film would gain from each in one line, from its plan and what was left open. Say too that they can tell you at any later time. When they said already what they want, do not ask. Leaving it is an answer: the film is done, and you do not ask again. The full size comes first when they want both, since the project for the editing program is made of the clips that stand in the scenes.
2. **Ask where.** On the next card, which program they use. `export_edit` without an editor lists what there is; leave out what it says is not there. `computer`, where you have it, shows what is installed: put that first and say that it is on their computer.
3. **Export** with `export_edit`. It does not need their yes again: nothing in the film changes.
4. **Open it** with `use_computer`, in the program they chose. ForeLens asks them for that program itself the first time. Where you have no such tool, or they do not allow it, tell them what the project is called and where it lies; the rest is theirs.
5. **Look at it before you touch it**: every scene there and in its order, no sound on the pictures, the voices, sounds, music and subtitles on their tracks, nothing marked as missing. Something wrong with the export is told, not mended by hand.
6. **Then ask what they want**, unless they said it: do it themselves, or have you do it. With the second, name the three or four things you would do, each with its place in the film. What they did not ask for, you do not do.
7. **Have it judged.** When the editing is done, export the finished film from the program into `outside/` of the project and call `review_film` with that file as `edited`, and in `meant` what was cut or changed on purpose. Somebody who took no part in it, the actors and the audiovisual agent hold it against the film before. Mend what they find, export and call it again, and then put the film to the user with what was found and what you did. When the user edited it themself, offer them the same: they export it and say where it lies (`take_outside_files` brings it in), and what is found is told to them, not changed.

Put the stage into the task table as one row, with what is to be done there, and close it when the user has what they wanted.

## What goes where

| What is to change | Where |
|---|---|
| A picture that is wrong, a performance, a line, a voice | in ForeLens: the scene is made again, looked at and exported anew |
| The order of shots, a cut a few frames earlier, a pause left out, loudness, a sound moved | in the program, on the clips; where another version of the film should have it too, in ForeLens |
| Transitions, titles, lettering, effects, filters, colour, covers | in the program |

Each export is a new project beside the one before, and nothing goes back from the program into ForeLens. So mend in ForeLens what belongs there before the editing starts, and when something has to be made again afterwards, say that what was done in the program is not in the new export. One clip can be exchanged there by hand instead, with the same length.

A cut that ForeLens made tells the story already. A transition is laid only where it says something, another time, another place, a blow; between two shots of one scene there is none.

## What is on the tracks

The pictures carry no sound. What is said lies on a track of its own, cut line by line; what else is heard in the clips (`ambience`), cut with the shots; then effects and music laid under them, one file each; then the subtitles, in the program's own text where it has one. ForeLens takes the sound of a clip apart for it, which needs the Orime Token API key and a minute or two the first time. Without the key a clip's sound is one track, and you say so.

Sounds that were mixed into one file before they were laid come as that one file, apart from the voices: ForeLens cannot know what was in it. They are mostly still in the project by themselves, in `audio/` and `generated/`, and the script that mixed them says when each begins and how loud it is. When the user needs them apart, put the scene together again with `place_real_video`, every sound as a file of its own with the timing and loudness it had, hold both against each other by ear (`listen`) and by length, and then export.

## Working in the program

- Work in the project you exported and in no other. Projects of the user's own are not opened, changed or deleted.
- Nothing leaves the computer and nothing is paid for by you: signing in, buying, sharing and uploading are the user's. A window that asks for one of them is closed or left to them, and what needs it is done another way or named as theirs. Effects marked for members are not used unless the user has them.
- These programs draw most of their window themselves, so few controls have a token. Look at the picture of the window, click by its pixels, and look again: a click that was sent is not one that did something. The time shown beside the player says where the playhead is.
- One step, one look. When it did something else, undo it at once, before the next one.
- Small number fields often take no typing in the background. The arrows beside them, a slider or a menu do the same.
- A window in front of the others, a hint, a sign-in, a question, takes every key and click: deal with it first.
- 剪映 and CapCut list drafts when they start, and save by themselves. After a draft was opened there its file can be read by nobody else, so everything goes through the window. 剪映 may not answer for some seconds after it opened a draft.
- Premiere, DaVinci Resolve and Final Cut Pro open the exported file as an import: a new project, or the timeline in the one that is open. Say which before you do it when one of the user's own is open.
- The finished film is exported from the program to have it judged, or when the user asks for it, always into `outside/` of the project.
