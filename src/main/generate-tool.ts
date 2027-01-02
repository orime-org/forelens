import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { z } from 'zod'
import { resolveSegments } from '../shared/edit-version.js'
import { FINAL_OF, isFinal, modelProblem, SOUND_OF_PICTURE, SOUND_OF_PICTURE_SECONDS, STORY_VIDEO, WORDS_VIDEO } from '../shared/film-models.js'
import type { GenerationRequest } from '../shared/workspace/records.js'
import {
  generatedFrames,
  isCharacter,
  isPlace,
  loneFrames,
  onlyShots,
  pictureProblem,
  pictureTooMany,
  wholePictures,
  readLibrary,
  thingsIn,
  seenIn,
  speakersIn,
  onlyTimbre,
  voiceProblem,
  type Library,
} from '../shared/workspace/pictures.js'
import { standingProblem, viewProblem, viewsAsNow } from '../shared/workspace/standing.js'
import { drawnFromProblem, mendsItself, oldAmong } from '../shared/workspace/roots.js'
import { feelingProblem, plannedShots } from '../shared/workspace/acting.js'
import { madeOfStretch, whiteFramesIn, whiteModelProblem } from '../shared/workspace/white-model.js'
import { madeFiles } from './made-by.js'
import { causesOf } from './scene-review.js'
import { askBeforeNext, reviewWords, wrongWith, type Words } from './film-review.js'
import { scenesBegun } from './scene-order.js'
import { planIn } from './plan.js'
import type { Judge } from './judging.js'
import { fileSeconds, filesIn, listModels, beingJudged, waitingTasks } from './gateway.js'
import type { Tool } from './agent-tools.js'
import { askedOnce } from './asked-once.js'
import { loadRecords } from './chat-log.js'
import {
  type Studio,
  type Keep,
  type Submitting,
  tool,
  FILE_INPUTS,
  staged,
  namesInSet,
  comparedFile,
  hasCameras,
  placedIn,
  planProblem,
  weighed,
} from './studio.js'
import { finalInput, neverShown, roomFor, unnamedReferences, shapeProblem, pictureSizes, referenceFiles, givenFiles, besideIt } from './clip-input.js'
import { ofUnknownOrigin, outOfDate, pickedByUser } from './film-library.js'
import { colouredAsInModel, thingsColoured, withModelOnly } from './white-colors.js'
import { THINGS } from '../shared/review.js'
import { ownersOnWords } from './owners-look.js'
import { lackingOf, plainlySeen, readRegister, registerText } from './register.js'
import { playersIn, scenesOfStills, subjectOfMade, tryBefore, type AsActor } from './look-at-made.js'

// The library for a clip made from a stretch of its scene: only the shots seen in it, counted as the plan counts them. A
// shot that only leads in or out, for the join, is there for a second at most.
function inThisClip(root: string, studio: Studio, library: Library, from: string[]): Library {
  const stretch = madeOfStretch(from)
  if (!stretch) return library
  const b = studio.bundle(root, stretch.scene)
  const cut = resolveSegments(b.cut, b.scene.lengthFrames)
  const planned = plannedShots(library.scenes.find((s) => s.id === stretch.scene)?.summary ?? '').shots.length
  if (cut.length !== planned) return library
  const shots = cut.flatMap((x, i) => {
    const seen = Math.min(x.endFrame, stretch.to) - Math.max(x.startFrame, stretch.from)
    return seen > Math.min(b.fps, x.endFrame - x.startFrame - 1) ? [i + 1] : []
  })
  return onlyShots(library, stretch.scene, shots)
}

// Generates with a model of the gateway, once everything that can be known before it is paid for has been checked.
export const generateTool = (root: string, studio: Studio, judge: Judge, keep: Keep, make: Submitting, asActor?: AsActor): Tool =>
  tool(
    'generate',
    'Generates with a model of the gateway: images, video, audio. It starts at once and asks the user nothing: they look at the result and pin notes on it, and you mend what they name. It is paid for, so call it when the input is ready and every check before it is done, one call per clip. Files in the input may be given as paths in the project folder (renders/…, generated/…, models/…); they are uploaded for the model. The files in `images`, `videos` and `audios` are named in the prompt by their place: {{ref:images:1}} is the first of `images`. What the prompt leaves open the model makes up, so the words have to settle everything that matters, every turn, look, step and reach with its direction where it is first named (over which shoulder, to which side of the picture), and for a body that goes, turns, sits or takes something what carries its weight and what each hand touches (for a picture the whole pose: the reference-pictures skill, "The words settle it"). Of what each person feels at that moment, calm included, give the feeling, its strength and the sign that shows it, and leave the playing to the model; only a face near enough to be read, whose feeling turns in the shot or is hidden, has its brow, eyes and mouth told as the seedance-video-prompt skill says. It is turned down when `feelings` or the prompt leaves out anyone seen or heard. The ways-to-generate skill says which way of generating fits. A clip in which anyone or any place of the film is seen is made with seedance-2.5-text-to-video from the white-model video, and is turned down until check_scene has nothing open, review_scene has nothing open for the scene as it is now, and that recording is in `videos`. Follow the reference-pictures skill for a picture of a character, place or thing, and the voices-and-sound skill for a character\'s voice and for music. A video needs the picture in use of everyone and every place seen in it and the voice in use of everyone who has a line in it, and is turned down without; so is a scene cut into pieces that fits in one clip, a second scene before the clip of the first has been held against its white model in every shot, and a clip made again without saying what was wrong. Follow the seedance-video-prompt skill for a Seedance video. Before a video is submitted ForeLens has somebody who did not write the prompt judge it once, and at the same time its actors what it says of them and the audiovisual agent what it says of places, things, light and sound, which takes some minutes: only what contradicts itself or cannot happen is sent back, and once you have changed it, it goes through. The words of a picture or a sound are read for one thing only, whatever would come into it that does not belong there, and it is looked at when it is there. Until this call has answered nothing is being generated yet, so do not say that it is; when your reply ends before that, it goes on by itself and the answer comes to you as a new message. ' +
      'The task runs in the background and its report, naming the files saved under generated/, comes back to you as a new message after your reply has ended: do not wait for it in this one. It says too what somebody who did not make it found when they looked at it.',
    z.object({
      title: z.string().min(1).max(60).describe("What is generated, in the user's language"),
      model: z.string().min(1),
      input: z.record(z.string(), z.unknown()).describe("The model's parameters, e.g. prompt, duration, resolution, images, videos"),
      scene: z
        .string()
        .optional()
        .describe(
          'The scene id, when this one clip is the whole real video of that scene: ForeLens puts it in the scene as its newest finished version as soon as it is done. Left out for one shot of several, a picture or a sound',
        ),
      shows: z
        .string()
        .optional()
        .describe(
          'For a picture: the one character, place or thing it is of, named exactly as `library` has it. When they have a base picture, that file goes into `images`, since every other picture of them is drawn from it and from no other',
        ),
      state: z
        .string()
        .optional()
        .describe(
          'With `shows`, for a picture of them in a state of the plan ("states" of a scene: another age, other clothes, hurt, wet, a place after the fire): its name there. Left out for the base picture itself and for another view of the same look',
        ),
      new_base: z
        .string()
        .min(1)
        .optional()
        .describe(
          'With `shows`, only to replace their base picture: what is wrong in it, or what the user said. Everything made from the old one is made again',
        ),
      scenes: z
        .array(z.string())
        .optional()
        .describe(
          "The ids of the scenes it is made for, by which the user finds it in the asset library; a sheet of a character, place or thing needs none. For a video, always: all the scenes it shows any part of. Empty only when nobody, no place and no line of the film is in it, or for the recording of a character's voice",
        ),
      without_white_model: z
        .string()
        .min(1)
        .optional()
        .describe(
          "Only when the user themself asked for this clip to be made without the white model, after you told them what that means: camera, paths and timing are then the model's own, and so are faces and voices unless pictures carry them. What they said, in their words. Never your own choice",
        ),
      again: z
        .string()
        .min(1)
        .optional()
        .describe(
          "For a scene that has a clip already: what is wrong with it, which step that comes from and what you changed there, in the user's language. For a picture of a moment or a view of a place that has been painted twice with nothing severe left: what the user wants different in it, which picture it is made from has been replaced since, or what came out wrong in a clip made from it because of it; small things its review left are no reason",
        ),
      meant: z
        .array(z.string().min(1))
        .default([])
        .describe(
          'When its words were turned down and you do not agree with a point, or what it asks for is meant so: which point, and why it is no fault, by what the words, a file, the plan or the user says. Whoever judges the words next reads it and decides',
        ),
      full_size_wanted: z
        .string()
        .min(1)
        .optional()
        .describe(
          'Only for the full size of a sample: what the user said when they asked for it larger, in their words. Never your own choice, and their agreeing to the film or telling you to go on is not asking for it',
        ),
      not_seen: z
        .array(z.string())
        .optional()
        .describe('Characters, places or things of those scenes that are not to be seen in it, and characters the prompt only speaks of'),
      feelings: z
        .array(
          z.object({
            name: z.string().min(1).describe('Who, named exactly as in the script'),
            shot: z
              .number()
              .int()
              .positive()
              .optional()
              .describe(
                'The planned shot it is for, counted from 1; for a clip that is a whole scene (`scene`), one entry for every shot of its "acting" and everyone in it',
              ),
            words: z.string().min(1).describe('The piece of the prompt that says what they feel there and what shows it, exactly as it stands in the prompt'),
          }),
        )
        .optional()
        .describe('Always, for a picture, a video and a sound alike: what everyone seen or heard in it feels, calm included. Empty only when nobody is'),
    }),
    (made, signal) =>
      askedOnce(root, made.title, async () => {
        const {
          title,
          model,
          input: asked,
          scene,
          shows,
          not_seen = [],
          meant,
          state,
          new_base: anew,
          without_white_model: free,
          full_size_wanted: wanted,
          again,
          feelings,
        } = made
        if (scene) studio.bundle(root, scene)
        const wrong = modelProblem(model)
        if (wrong) throw new Error(wrong)
        const key = studio.gatewayKey()
        if (!key) return studio.text('gen.noKey')
        const records = loadRecords(root)
        // A picture of a state is for the scenes the plan has it in.
        const inState = state
          ? readLibrary(records)
              .scenes.filter((s) => s.states?.some((x) => x.name === shows && x.state === state))
              .map((s) => s.id)
          : []
        const told = made.scenes ?? (scene ? [scene] : inState.length > 0 ? inState : undefined)
        const painted = shows ? [] : scenesOfStills(readLibrary(records), filesIn(root, asked))
        const scenes = painted.length > 0 ? [...new Set([...(told ?? []), ...painted])] : told
        // Every clip is a sample first, which the user sees before its full size is paid for.
        const input = isFinal(model)
          ? finalInput(root, model, asked, wanted)
          : withModelOnly(onlyTimbre(readLibrary(records), model in FINAL_OF ? { ...asked, draft: true, resolution: '480p' } : asked))
        const unnamed = unnamedReferences(input)
        if (unnamed.length > 0)
          throw new Error(
            `the prompt does not say what these files are for: ${unnamed.join(', ')}. Name each of them in the prompt with who or what it shows and what to take from it, or leave it out.`,
          )
        const gone = FILE_INPUTS.flatMap((name) => input[name]).filter(
          (f): f is string => typeof f === 'string' && !/^[a-z]+:/i.test(f) && !existsSync(resolve(root, f)),
        )
        const early = FILE_INPUTS.flatMap((name) => input[name]).filter(
          (f): f is string => typeof f === 'string' && beingJudged(root).includes(f.replace(/^\.?\//, '')),
        )
        if (early.length > 0)
          throw new Error(`Somebody who did not make it is still looking at ${early.join(', ')}. Their report comes by itself; make nothing from it before.`)
        // A picture or clip found wrong is wrong in everything made from it, but for the picture that is mended here itself.
        const faulty = FILE_INPUTS.flatMap((name) => input[name])
          .filter((f): f is string => typeof f === 'string')
          .map((f) => f.replace(/^\.?\//, ''))
          .filter((f) => isFinal(model) || !mendsItself(readLibrary(records), f, { shows, state, anew }))
          .flatMap((f) => (wrongWith(root, f) ? [`${f}:\n${wrongWith(root, f)}`] : []))
        if (faulty.length > 0)
          throw new Error(
            `Somebody who did not make them found these wrong, and what is wrong in them would be wrong in what is made from them:\n${faulty.join('\n')}\nMake them again first; when you do not agree with what was found, answer_review has somebody new decide; or, when the user has said that one is good as it is, put that down with accept_result.`,
          )
        const files = FILE_INPUTS.flatMap((name) => input[name]).filter((f): f is string => typeof f === 'string')
        const unknown = ofUnknownOrigin(
          root,
          [...FILE_INPUTS.slice(0, 3).flatMap((name) => input[name])].filter((f): f is string => typeof f === 'string'),
        )
        if (unknown.length > 0)
          throw new Error(
            `Nobody can tell where these come from: ${unknown.join(', ')}. For one you cut out of another file, say so with add_to_library (\`cut_from\`); a still of the scene you take again with photograph_shot or photograph_set; anything else is made with generate.`,
          )
        const sources = [...files, ...(isFinal(model) ? [String(input['draft'])] : [])].map((f) => f.replace(/^\.?\//, ''))
        const picked = pickedByUser(root)
        const old = outOfDate(
          root,
          oldAmong(
            readLibrary(records),
            madeFiles(root),
            sources.filter((f) => !picked.includes(f)),
            shows,
            anew !== undefined,
          ),
          true,
        )
        const rooted = shows && !isFinal(model) ? drawnFromProblem(readLibrary(records), { shows, state, anew }, input, madeFiles(root), picked) : null
        if (rooted) throw new Error(rooted)
        const unplaced = shows && state === undefined && !anew && !isFinal(model) ? viewProblem(readLibrary(records), madeFiles(root), shows, input) : null
        if (unplaced) throw new Error(unplaced)
        if (old) throw new Error(old)
        const draft = isFinal(model) ? wrongWith(root, String(input['draft']), true) : null
        if (draft)
          throw new Error(
            `The full size shows everything the sample shows, and this is still wrong in it:\n${draft}\nMend it and make a new sample first, or, when the user has said that it is good as it is, put that down with accept_result.`,
          )
        if (gone.length > 0) throw new Error(`There is no such file in the project folder: ${gone.join(', ')}.`)
        if (model === SOUND_OF_PICTURE && fileSeconds(root, String(input['video'])) > SOUND_OF_PICTURE_SECONDS + 0.1)
          throw new Error(
            `${model} makes the sound of the first ${SOUND_OF_PICTURE_SECONDS} seconds only, and this clip is ${fileSeconds(root, String(input['video']))} seconds long. Take the stretch whose sound is wanted with take_clip and silent.`,
          )
        const listed = (await listModels()).find((m) => m.id === model)
        const strange = listed?.modality === 'audio' ? [] : neverShown(String(input['prompt'] ?? ''))
        if (strange.length > 0)
          throw new Error(
            `the model sees this prompt and its files, and nothing else of the film: ${strange.join(', ')} says nothing to it, or is painted into the picture as writing. Say a colour and a light as anyone sees them ("warm lamplight", "dull brick red"), and of another scene or clip what it is that is to be the same, or give its picture. Where the words come from the film's style, put them right there too.`,
          )
        if (listed?.modality === 'video' && !isFinal(model)) {
          const shapes = shapeProblem(await pictureSizes(root, input))
          if (shapes) throw new Error(shapes)
          if (!scenes) throw new Error('say in `scenes` which scenes this video shows')
          const green = colouredAsInModel(String(asked['prompt'] ?? ''), thingsColoured(studio, root, readLibrary(records), filesIn(root, input)))
          if (green.length > 0)
            throw new Error(
              `${green.join(', ')}: these are colours of the white model, where they only tell things apart, and the model paints what it reads: "the green chair" came out green beside a picture with a blue one. Name a thing by what it is and where it stands and say whose picture it has ("the chair at the window, as in {{ref:images:2}}"), and a colour only when it is the one it has in that picture, as anyone would describe it. People may still be told apart by the colour of their pillar.`,
            )
          const room = roomFor(String(asked['prompt'] ?? ''), Number(input['duration']) || 0)
          if (room.is > room.most)
            throw new Error(
              `the prompt is ${room.is} long, and there is room for ${room.most} (Chinese characters, or half an English word each; spoken lines and file marks are not counted). The more it says, the less the model follows the white model, and what it does right by itself comes apart. Do not shorten sentence by sentence: write it anew. Say who is who in the white model and what each picture is; then for each shot its size, as it is in the white model, and what happens, as whole movements with the way they go in the picture, what is felt, and what a hand touches; then what is heard. Leave out what the white model shows (places, paths, seconds), what the pictures show, how a body does what everybody does, and what would be so anyway.`,
            )
          const library = inThisClip(root, studio, readLibrary(records), filesIn(root, input))
          if (
            scenes.length === 0 &&
            speakersIn(
              library,
              library.scenes.map((s) => s.id),
              String(input['prompt'] ?? ''),
            ).length > 0
          )
            throw new Error('Lines of the script are spoken in this clip, so it belongs to the story: name its scenes in `scenes`.')
          if (scenes.length > 0 && !free) {
            const coming = waitingTasks(root)
              .filter((w) => !w.got)
              .map((w) => ({ file: `${w.id}.mp4`, ...(w.from ? { from: w.from } : {}) }))
            const problem = whiteModelProblem(
              scenes.map((id) => staged(root, studio.bundle(root, id), id)),
              input,
              model,
              [...madeFiles(root), ...coming],
              again,
            )
            if (problem) throw new Error(problem)
            const unregistered = lackingOf(library, readRegister(root), await plainlySeen(studio, root, filesIn(root, input)), scenes)
            if (unregistered.length > 0)
              throw new Error(
                `Plainly seen in this clip, and nobody has settled what they look like: ${unregistered.join(', ')}. What is only somewhere on the picture of a room comes out another way in every clip: the chair of one scene blue, in the next one green. The audiovisual agent reads them from their base picture into the register, which takes minutes: pass these names to it through the director with ask_director, and call this again when they are registered. Then name each as the register in \`library\` has it.`,
              )
          }
          const things =
            scenes.length > 0
              ? thingsIn(
                  library,
                  scenes,
                  scenes.flatMap((id) => namesInSet(studio, root, id)),
                  String(input['prompt'] ?? ''),
                )
              : []
          const seen = [...new Set([...scenes.flatMap((id) => seenIn(library, id, namesInSet(studio, root, id))), ...things])].filter(
            (name) => !not_seen.includes(name),
          )
          // The user who asked for words alone was told what is lost; everything else is made from the pictures.
          const placed = placedIn(studio, root, library, scenes).filter((s) => seen.includes(s.place))
          const problem =
            free && model === WORDS_VIDEO
              ? null
              : (standingProblem(library, madeFiles(root), placed, input) ??
                pictureProblem(library, seen, wholePictures(library, madeFiles(root), input), scenes, viewsAsNow(library, madeFiles(root), placed)) ??
                pictureTooMany(library, seen, wholePictures(library, madeFiles(root), input), scenes, viewsAsNow(library, madeFiles(root), placed)))
          if (problem) throw new Error(problem)
          const silent =
            free && model !== STORY_VIDEO
              ? null
              : voiceProblem(library, speakersIn(library, scenes, String(input['prompt'] ?? '')), input, !!listed.input_schema?.properties?.['audios'], scenes)
          if (silent) throw new Error(silent)
          const lone = seen.length > 0 ? loneFrames(library, madeFiles(root), input) : []
          if (lone.length > 0)
            throw new Error(
              `${lone.join(', ')} was generated by itself. Shots whose frames know nothing of each other each show another room and other things, and cannot be cut together. Make it again over its own still from photograph_shot, with a finished frame of another shot in this place in \`images\` for what everything looks like, as the ways-to-generate skill says.`,
            )
          const compared = generatedFrames(madeFiles(root), input).map((file) => ({ file, on: comparedFile(file) }))
          const unseen = compared.filter((f) => !existsSync(join(root, f.on)))
          if (unseen.length > 0 && scenes.some((id) => hasCameras(studio, root, id)))
            throw new Error(
              `Not held against the white model yet: ${unseen.map((f) => f.file).join(', ')}. Call photograph_shot with the scene, the frame it shows and the picture as \`over\`, open what comes back, and look at every person and thing: in its place, at its size, turned the right way. A video copies what is wrong in its frame. Make a frame that does not fit again, then call generate.`,
            )
        }
        const colored = listed?.modality === 'image' ? whiteFramesIn(madeFiles(root), filesIn(root, input)) : []
        if (colored.length > 0)
          throw new Error(
            `${colored.join(', ')} is a frame of the white-model video, and a picture painted from it keeps some of its colours: a blue box on the table, a cyan mat, a red door. Take the still with photograph_shot, which has none, with \`without\` when nobody is to be in it, and say what each thing is by where it is and not by a colour.`,
          )
        // A moment of a shot shows the same people and place as every clip.
        if (listed?.modality === 'image' && !shows) {
          const library = readLibrary(records)
          const named = [
            ...(feelings ?? []).map((f) => f.name),
            ...(scenes ?? []).flatMap((id) => library.scenes.find((s) => s.id === id)?.set?.name ?? []),
          ].filter((name) => isCharacter(library, name) || isPlace(library, name))
          const seen = [...new Set([...named, ...(scenes ? thingsIn(library, scenes, [], String(input['prompt'] ?? '')) : [])])].filter(
            (name) => !not_seen.includes(name),
          )
          const placed = placedIn(studio, root, library, scenes ?? []).filter((s) => seen.includes(s.place))
          const problem =
            standingProblem(library, madeFiles(root), placed, input) ??
            pictureProblem(library, seen, wholePictures(library, madeFiles(root), input), scenes, viewsAsNow(library, madeFiles(root), placed))
          if (problem) throw new Error(problem)
        }
        if (!isFinal(model)) {
          const library = readLibrary(records)
          // Who stands in the set is known for a clip; for a picture, whom it is of and whom its words name.
          const people = listed?.modality === 'video' ? (scenes ?? []).flatMap((id) => seenIn(library, id, namesInSet(studio, root, id))) : shows ? [shows] : []
          const problem = feelingProblem(
            library,
            { scenes: listed?.modality === 'video' ? (scenes ?? []) : [], people, absent: not_seen, whole: scene !== undefined },
            input,
            feelings,
          )
          if (problem) throw new Error(problem)
        }
        let left = ''
        if (!isFinal(model)) {
          const stop = await askBeforeNext(
            root,
            subjectOfMade(root, { title, scene, shows, from: filesIn(root, input) }, listed?.modality ?? 'image'),
            judge,
            signal,
            again,
            anew !== undefined,
          )
          if (stop) throw new Error(stop)
          const plan = planIn(records, scenes ?? [])
          const unsettled = await planProblem(root, scenes ?? [], judge, signal)
          if (unsettled) throw new Error(unsettled)
          // Of a picture or a sound only what does not belong in it is looked for: it is there soon and looked at then.
          const clip = listed?.modality === 'video'
          if (clip || typeof input['prompt'] === 'string') {
            const single = ['image', 'end_image', 'video', 'audio'].flatMap((name) =>
              typeof input[name] === 'string' ? [{ mark: `\`${name}\``, file: input[name] }] : [],
            )
            const sent = [...referenceFiles(input), ...single]
            const given = await givenFiles(root, studio, keep, sent)
            if (clip) {
              const names = sent.map((x) => x.file)
              given.pictures.push(...(await besideIt(root, studio, keep, names)))
              const before = tryBefore(root, subjectOfMade(root, { title, scene, shows, from: [] }, 'video'), names)
              given.files.push(...before.files)
              given.pictures.push(...before.pictures)
            }
            const library = readLibrary(records)
            const of = shows && `${shows}${state ? ` as "${state}"` : ''}`
            const still =
              listed?.modality === 'audio'
                ? `"${title}", a sound: ${of ? `the voice of ${of}, alone` : 'music, an effect, an ambience or the words of a narrator, by itself'}`
                : of
                  ? isPlace(library, shows)
                    ? `the picture that settles what the place ${of} looks like, with nobody in it`
                    : `the picture that settles what ${of} looks like, alone on empty ground, given to every clip`
                  : `"${title}", a picture of one moment or of what its words say`
            const words: Words = {
              title: clip ? (shows ?? scene ?? title) : still,
              still: !clip,
              first: clip && !!scenes?.length && !scenes.some((id) => scenesBegun(root).includes(id)),
              called: shows ?? (clip ? undefined : title) ?? plan.scenes.find((_, i) => scenes?.[i] === scene)?.title,
              input,
              ...given,
              plan,
              whole: scene !== undefined,
              meant,
              ...(clip ? { room: roomFor(String(asked['prompt'] ?? ''), Number(input['duration']) || 0) } : {}),
              causes: free || !clip ? [] : (scenes ?? []).flatMap((id) => (hasCameras(studio, root, id) ? causesOf(root, id, studio.bundle(root, id)) : [])),
              ...(clip
                ? { register: registerText(root, [...plan.scenes.map((s) => s.place), ...plan.scenes.flatMap((s) => (s.things ?? []).map((p) => p.name))]) }
                : {}),
            }
            const inSet = (scenes ?? []).flatMap((id) => namesInSet(studio, root, id))
            const owners = [
              ...playersIn(library, { shows, scene, scenes: scenes ?? [], prompt: String(input['prompt'] ?? ''), from: filesIn(root, input) }, 'video', inSet),
              THINGS,
            ]
            const [seen, theirs] = await Promise.all([
              reviewWords(root, words, judge, signal),
              clip && scenes?.length && asActor
                ? ownersOnWords(root, studio, planIn(records), words, owners, asActor, signal)
                : { open: '', left: '', said: [] },
            ])
            seen.open = [seen.open, theirs.open].filter(Boolean).join('\n')
            seen.left = [seen.left, theirs.left].filter(Boolean).join('\n')
            if (seen.open)
              throw new Error(
                `${studio.text('gen.words.wrong')}\n${weighed(seen.open, studio.text)}${seen.asked ? '' : `\n\n${studio.text('gen.words.next')}`}`,
              )
            if (seen.left) left = `\nNoted in the prompt, for when it is written again; nothing waits for it:\n${seen.left}`
          }
        }
        const request: GenerationRequest = {
          title,
          model,
          input,
          ...(scene ? { scene } : {}),
          ...(shows ? { shows } : {}),
          ...(state ? { state } : {}),
          ...(anew ? { anew } : {}),
          ...(scenes ? { scenes } : {}),
        }
        // Asked for in a turn that is over, it is one piece of work with its judging, and has one report.
        signal.throwIfAborted()
        // Looking at the words takes minutes, and what the user says meanwhile can be that it is not to be made.
        if (make.spokenTo?.())
          throw new Error(
            'Nothing was sent: the user wrote to you while this was looked at, and you have not read it yet. Read it now, and call generate again only when it still fits what they say. Words that were found right are not looked at again.',
          )
        const report = make.submit(request, signal)
        if (report) return report
        return `"${title}" is being generated. Its report, naming the files, comes to you as a new message once this reply of yours has ended: do not wait or check for it here, and do not call generate again for it. The user sees that it is being made, and sees the result by itself. End your reply; there is nothing for them to confirm.${left}`
      }),
  )
