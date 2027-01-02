import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, relative, resolve, sep } from 'node:path'
import { z } from 'zod'
import { CameraSchema } from '../shared/camera.js'
import { resolveSegments } from '../shared/edit-version.js'
import { spokenSpans } from '../shared/loudness.js'
import { SHOT_LIBRARY } from '../shared/shot-library.js'
import { shotFrames, shotOf } from '../shared/shot-page.js'
import { mediaOf, titleOf, viewedAs } from '../shared/made-files.js'
import { FILM_MODELS, modelProblem } from '../shared/film-models.js'
import { baseOf, picturesInUse, readLibrary, voicesInUse } from '../shared/workspace/pictures.js'
import { assetOf, listed as listedFiles, madeForScene, madeOutOf, replacedIn, traced } from '../shared/workspace/roots.js'
import { madeOfStretch, recordingFile, whiteModelNotRight } from '../shared/workspace/white-model.js'
import { WEAR } from '../shared/wear.js'
import { madeFiles, noteMaker } from './made-by.js'
import { standsIn } from '../shared/workspace/standing.js'
import { changesOf } from './scene-review.js'
import { letGo, letGoInWords, lookAtDrawn, reviewFilm, type FilmScene } from './film-review.js'
import { planIn } from './plan.js'
import type { Judge } from './judging.js'
import { fileSeconds, listModels, priceText } from './gateway.js'
import type { Tool } from './agent-tools.js'
import { loadRecords } from './chat-log.js'
import {
  type Studio,
  type Submitting,
  type Keep,
  write,
  tool,
  recordingMark,
  sceneMark,
  showsNow,
  staged,
  comparedFile,
  joinsInside,
  FILE_INPUTS,
} from './studio.js'
import { HOW_SCENES_ARE_DRAWN, sceneFields, actionFrames, spokenLines, strangers, motionProblems, whoIsWhichColor } from './scene-words.js'
import { leftWithout, libraryText, placeInLibrary, filmFiles, outOfDate, sharedPlace } from './film-library.js'
import { isExtra, type SceneBundle } from '../shared/scene-file.js'
import { clipSheets, heardIn, spread } from './clip-input.js'
import { picturesText } from './cuts.js'
import { OUTSIDE_DIR } from '../shared/outside-tools.js'
import { countShots, countText, shotLists } from './counting.js'
import { cutsIn } from './frames-measured.js'
import { notForUse, type AsActor } from './look-at-made.js'
import { clipsToRemake, remake, showingOld } from './row-check.js'
import { blinks, blinksInWords, closely, drawn, drawnBefore, framesChanged, goneTooSoon, keepDrawn, stretches, wordsInTheWay } from './drawn-shot.js'
import { generateTool } from './generate-tool.js'
import { registerText } from './register.js'
import { registerTool } from './register-tool.js'
import { ownersOnFilm } from './owners-look.js'
import { sceneOrder } from './scene-order.js'
import { takeApart } from './take-apart.js'
import { subtitleTool } from './subtitle-tool.js'
import { exportEditTool } from './edit-tool.js'
import { reviewSceneTool } from './white-review.js'

// What the window answers to placeCamera.
const PlacedSchema = z.object({
  placed: z.object({ who: z.string().nullable(), other: z.string().nullable(), camera: CameraSchema, behind: z.array(z.string()) }).nullable(),
  sheet: z.string().nullable(),
})

const Point = z.tuple([z.number(), z.number(), z.number()])

// A mark for the name of a still that leaves some people in, or the next one of the same frame without them, or with
// others, would be saved over it.
function stays(b: SceneBundle, without: string[]): string {
  const left = Object.keys(b.scene.entities).filter((id) => b.scene.entities[id]!.kind === 'character' && !without.includes(id))
  return left.length > 0 ? `-${createHash('sha256').update(left.toSorted().join('\n')).digest('hex').slice(0, 6)}` : ''
}

// Who of the extras a still has, from left to right: seen from the other end of the room the picture had two of them the
// wrong way round.
function extrasIn(b: SceneBundle, frame: number, camera: string | undefined, without: string[] = []): string {
  if (!Object.keys(b.scene.entities).some((id) => isExtra(b, id) && !without.includes(id))) return ''
  const shot = camera ? 1 : resolveSegments(b.cut, b.scene.lengthFrames).findIndex((x) => frame >= x.startFrame && frame < x.endFrame) + 1
  const said = changesOf(b, camera).extras.find((x) => x.startsWith(`shot ${shot},`))
  return said ? ` The extras in it${said.slice(said.indexOf(','))} Say of each by this order who it is.` : ''
}

// The tools of an agent that shoots and makes. `make`: left out for a background job, which has no chat to show it in.
export function filmTools(root: string, studio: Studio, agentId: string, judge: Judge, make?: Submitting, asActor?: AsActor): Tool[] {
  const keep: Keep = (file, bytes, from = []) => {
    noteMaker(
      root,
      file,
      agentId,
      from.map((f) => f.replace(/^\.?\//, '')),
    )
    return write(root, file, bytes)
  }
  const tools: Tool[] = [
    tool(
      'scene_format',
      'How ForeLens draws a scene, every field a scene file and a prefab file may hold, and a complete scene file (a sample scene with people, props, actions on tracks, cameras and an edit version) to learn the format of scenes/<scene id>/scene.json from.',
      z.object({}),
      () => `${HOW_SCENES_ARE_DRAWN}\n\n${sceneFields()}\n\nA complete scene file:\n${studio.sceneExample()}`,
    ),
    tool(
      'check_scene',
      'Reads a scene file as the 3D view does and says what is wrong with it, or sums it up: length, cameras, the shots of the final cut and every action with their frames, the spoken lines with how long each takes, and the movements the user is shown as problems. Run it after every change to a scene file.',
      z.object({ scene: z.string().describe('The scene id') }),
      async ({ scene }) => {
        const b = studio.bundle(root, scene)
        const shots = b.cut.shots.map(
          (s, i) =>
            `${s.shotId} (camera ${s.cameraId}, made by ${s.madeBy === 'code' ? 'code: render_shot' : 'a video model'}) frames ${s.startFrame}-${(b.cut.shots[i + 1]?.startFrame ?? b.scene.lengthFrames) - 1}`,
        )
        return `Scene ${scene} is valid: ${b.scene.lengthFrames} frames at ${b.fps} fps, ${b.width}x${b.height}. Cameras: ${b.cameras.map((c) => (c.moves ? `${c.id} (moves, frames ${c.moves[0]!.frame}-${c.moves.at(-1)!.frame})` : c.id)).join(', ') || 'none'}. Final cut shots:\n${shots.join('\n')}\n${actionFrames(b)}\n${await spokenLines(b, root, studio)}\n${strangers(b, loadRecords(root))}${sharedPlace(root, scene)}${picturesText(b)}${countText(root, scene, b)}${motionProblems(b, studio.text)}`
      },
    ),
    exportEditTool(root, studio, homedir()),
    reviewSceneTool(root, studio, judge, keep, asActor),
    tool(
      'record_video',
      'Records a scene as white-model video or depth video (near is white, far is black), through one camera or along the final cut, whole or a stretch of it, into renders/<scene>/. The white-model video is what the real video is generated from. A depth video is recorded only when the user asks for one: given to the video model it adds nothing to the white model, makes every second cost half as much again and can turn people into the bare shapes it shows. The answer says which colour each person and thing has in the white model. The file is named after the scene as it is now: after any change to the scene, record it again.',
      z.object({
        scene: z.string(),
        camera: z.string().optional().describe('A camera id; left out, the final cut'),
        kind: z.enum(['white', 'depth']),
        from: z.number().int().nonnegative().optional().describe('The first frame, when only a stretch is wanted, such as one shot'),
        to: z.number().int().positive().optional().describe('The frame after the last one'),
      }),
      async ({ scene, camera, kind, from = 0, to }) => {
        const b = studio.bundle(root, scene)
        const end = to ?? b.scene.lengthFrames
        if (from >= end || end > b.scene.lengthFrames)
          throw new Error(`frames ${from} to ${end} are not a stretch of this scene, which has ${b.scene.lengthFrames} frames`)
        // What the user is asked to agree to, and what a clip is made from.
        if (kind === 'white' && !camera && from === 0 && end === b.scene.lengthFrames) {
          const problem = whiteModelNotRight([staged(root, b, scene)])
          if (problem) throw new Error(problem)
        }
        const bytes = await studio.window({ kind: 'recordVideo', root, sceneId: scene, camera: camera ?? null, depth: kind === 'depth', from, to: end })
        const stretch = from > 0 || end < b.scene.lengthFrames ? `-${from}-${end}` : ''
        const file = keep(recordingFile(scene, camera, kind, stretch, recordingMark(b)), bytes)
        const earlier =
          kind === 'white' ? madeFiles(root).filter((m) => madeOfStretch(m.from ?? [])?.scene === scene && !m.from!.some((f) => showsNow(f, b))) : []
        const before =
          earlier.length > 0
            ? `\nMade from the scene as it was before its last change; see for each whether what changed is seen in it, and have those made again:\n${listedFiles(
                readLibrary(loadRecords(root)),
                earlier.map((m) => m.file),
              ).join('\n')}`
            : ''
        const counted = kind === 'white' && !camera ? shotLists((await countShots(studio, root, scene, b)) ?? [], b.fps, from, end) : []
        const lists =
          counted.length > 0
            ? `\nWhat each shot shows of the film's list of things, by the seconds of this video; its clip has to show as many of each and nothing more:\n${counted.map((x) => `- ${x}`).join('\n')}`
            : ''
        return `Recorded ${file}: ${((end - from) / b.fps).toFixed(1)} seconds, ${b.width}x${b.height}.${
          kind === 'white'
            ? ` In it, those in the picture are: ${whoIsWhichColor(b)}.\nWho is where from left to right in each shot, its size, who stands or sits in it and which way each turns, for the words of its clip:\n${changesOf(
                b,
                camera,
              )
                .framed.map((x) => `- ${x}`)
                .join('\n')}${lists}${before}`
            : ''
        }`
      },
    ),
    tool(
      'render_shot',
      'Renders one shot of the final cut to video from a web page you write, at the film\'s picture size and frame rate and exactly as long as the shot, into renders/<scene>/<shot>-code.mp4. It costs nothing. First give 6 to 8 seconds of the shot in `at`, among them the first and last picture and every moment something appears, changes or is gone: they come back together on one sheet, without a video. Look at it, mend the page, and look again until it is right; then render the shot. For shots whose "madeBy" is "code": titles and credits, data and maps, screens of phones and computers, a product turning, abstract effects, flat 2D animation when that is the film\'s style; also words or graphics over a generated clip.\n' +
        "The page is one .html file in the project folder (shots/<scene>/<shot>.html) that fills the whole picture. It defines window.renderFrame = async (at) => {…}, which ForeLens calls once for every frame and waits for; the picture is taken when it returns. Everything drawn has to follow from `at`: the page's clock and Math.random stand where the frame says, and what is added up from one frame to the next comes out otherwise when a single frame is drawn. `at` is { frame, frames, seconds, fps, width, height, sceneFrame, camera: { position, target, fov (vertical, degrees), roll (degrees the picture leans: camera.rotateZ of it after lookAt) }, things: { <entity id>: { position, quaternion } } }: the scene's camera and the places of its people and things on that frame, in metres, y up; use that camera when the shot has to line up with the scene. CSS animations and <video> elements are set to the shot's time by themselves.\n" +
        'Three.js comes with ForeLens: import * as THREE from "three", and "three/addons/…" for its loaders and effects; make its renderer with preserveDrawingBuffer: true. Pictures, fonts, models and clips are loaded from the project folder by path (/models/cup.glb, /generated/a.mp4); nothing can be loaded from the network, so save what is needed in the project first. Words are read in passing: at least 5.5% of the picture\'s height tall (60 px at 1080p), a title larger, in a strong contrast to what is behind them, clear of the outer 5% of the picture, and there for a second and a half at the least, longer when there are more than a few. To put words over a generated clip, make that clip a full-picture <video muted> behind them and give it as `sound` too.\n' +
        'To mend one moment of a shot that is otherwise as the user wants it, give the seconds in `changes`: every other picture is held against the last rendering, and when one of them comes out differently the video stays as it was and you are told where.\n' +
        'A rendered shot is looked at by somebody who did not make it, which takes a few minutes; what they find comes back with the answer.',
      z.object({
        scene: z.string(),
        shot: z.string().describe('The shot id in the final cut'),
        page: z.string().describe('The .html file in the project folder'),
        sound: z
          .string()
          .optional()
          .describe('A sound or video file in the project folder that is heard with the shot from its first frame on; left out, the shot is silent'),
        at: z
          .array(z.number().nonnegative())
          .min(1)
          .max(12)
          .optional()
          .describe('Seconds of the shot to look at on one sheet, before it is rendered; left out, the whole shot is rendered to video'),
        changes: z
          .object({ from: z.number().nonnegative(), to: z.number().positive() })
          .optional()
          .describe('The seconds of the shot that are meant to be another picture than in its last rendering, when all the rest has to stay as it is'),
      }),
      async ({ scene, shot, page, sound, at, changes }, signal) => {
        const b = studio.bundle(root, scene)
        if (!/\.html?$/i.test(page) || !existsSync(join(root, page))) throw new Error(`there is no page ${page} in the project folder`)
        const frames = shotFrames(b, shotOf(b, shot))
        const name = `renders/${scene}/${shot.replace(/[^\w-]/g, '_')}-code`
        const logged = (problems: string[]): string => (problems.length > 0 ? `\nThe page logged:\n${problems.join('\n')}` : '')
        if (at) {
          const wanted = [...new Set(at.map((s) => Math.min(Math.round(s * b.fps), frames.length - 1)))].sort((x, y) => x - y)
          const { pictures, problems, clashes } = await studio.photographPage(
            page,
            wanted.map((f) => frames[f]!),
            { width: b.width, height: b.height },
          )
          return `Took ${keep(`${name}-sheet.jpg`, await studio.window({ kind: 'sheetOf', root, pictures }))}: seconds ${wanted.map((f) => (f / b.fps).toFixed(2)).join(', ')} of ${(frames.length / b.fps).toFixed(1)}, left to right, then down.${wordsInTheWay(clashes, 1)}${logged(problems)}`
        }
        const { pictures, marks, problems, texts, clashes, unsteady } = await studio.photographPage(
          page,
          frames,
          { width: b.width, height: b.height },
          [0.8, 0.5, 0.2].map((part) => Math.floor(part * frames.length)),
        )
        const now = drawn(marks, b)
        const before = drawnBefore(root, `${name}.mp4`)
        const changed = before && framesChanged(before, now)
        if (changes && !changed)
          throw new Error(
            before
              ? 'the shot is longer, shorter or of another size than when it was last rendered, so its pictures cannot be held against each other: render it without `changes`'
              : 'there is no rendering of this shot yet to hold it against: render it without `changes`',
          )
        const beside = changes ? changed!.filter((f) => f / b.fps < changes.from - 1e-6 || f / b.fps >= changes.to - 1e-6) : []
        if (beside.length > 0)
          throw new Error(
            `the video stays as it was: outside ${changes!.from}-${changes!.to} s the page also draws another picture at ${stretches(beside, b.fps)} s. Mend the page so that it does not, or say so to the user and render it with those seconds in \`changes\``,
          )
        const file = keep(`${name}.mp4`, await studio.window({ kind: 'encodePictures', root, pictures, fps: b.fps, sound: sound ?? null }))
        // The same picture as before keeps its marks, so that small steps nobody sees never add up.
        const kept = changed?.length === 0 ? before! : now
        keepDrawn(root, file, kept)
        studio.addToLibrary(root, { file, title: `${studio.text('made.code')} · ${shot}`, scenes: [scene] })
        const soon = goneTooSoon(texts, b.fps)
        const stills = [0, Math.floor(pictures.length / 2), pictures.length - 1].map((i, n) => keep(`${name}-${n + 1}.jpg`, pictures[i]!))
        const seconds = pictures.length / b.fps
        const quarters = Array.from({ length: Math.ceil(seconds * 4) }, (_, i) => i / 4)
        const plan = planIn(loadRecords(root), [scene])
        const finished = filmFiles(loadRecords(root)).find((s) => s.id === scene)?.file
        const looked = await (async () => {
          const beside = finished && existsSync(join(root, finished)) ? fileSeconds(root, finished) : 0
          return lookAtDrawn(
            root,
            {
              title: `${plan.scenes[0]?.title ?? scene} · ${shot}`,
              file,
              mark: createHash('sha256').update(kept.marks.join()).digest('hex'),
              shot: `shot ${b.cut.shots.findIndex((s) => s.shotId === shot) + 1} of the scene, ${seconds.toFixed(1)} s long.`,
              pictures: await clipSheets(
                root,
                studio,
                keep,
                `renders/looked/${scene}-${titleOf(file)}`,
                file,
                [...spread(quarters, 45), ...closely(marks, b.width).map((f) => (f + 0.5) / b.fps)].sort((x, y) => x - y),
              ),
              beside:
                beside > 0
                  ? await clipSheets(
                      root,
                      studio,
                      keep,
                      `renders/looked/${scene}-whole`,
                      finished!,
                      spread(
                        Array.from({ length: Math.ceil(beside) }, (_, i) => i),
                        9,
                      ),
                    )
                  : [],
              plan,
            },
            judge,
            signal,
          )
        })().catch((error: unknown) => ({ open: '', left: `Nobody could look at it: ${error instanceof Error ? error.message : String(error)}` }))
        const found = looked.open
          ? `\nSomebody who did not make it found it wrong; mend the page and render it again:\n${looked.open}`
          : looked.left && `\nSomebody who did not make it looked at it, and nothing keeps it back. What they noted:\n${looked.left}`
        return `Rendered ${file}: ${pictures.length} frames, ${(pictures.length / b.fps).toFixed(1)} seconds, ${b.width}x${b.height}. Its first, middle and last frame, to look at: ${stills.join(', ')}.${changed ? ` Another picture than in the last rendering: ${changed.length > 0 ? `${stretches(changed, b.fps)} s, no other` : 'none'}.` : ''}${soon.length > 0 ? `\nWords that are gone before a viewer has found and read them: ${soon.join('; ')}. Fewer words or more time, unless they are only there to be glimpsed.` : ''}${wordsInTheWay(clashes, b.fps / 2)}${blinksInWords(blinks(marks, b.width), b.fps)}${unsteady.length > 0 ? `\nDrawn once more by itself, the picture at ${unsteady.map((i) => (i / b.fps).toFixed(2)).join(', ')} s came out otherwise: the page adds something up from frame to frame. The video has it as it ran from the first frame on, but the sheet of single moments shows it otherwise. Work it out from \`at\`.` : ''}${logged(problems)}${found}\nplace_real_video puts it into the scene, with the clips of the other shots in shot order.`
      },
    ),
    tool(
      'photograph_page',
      'One picture of a page you wrote for the user to read (pages/<name>.html), all of it from top to bottom as ForeLens shows it, with what in it could not be loaded. Look at it before you link the page: the skill is explain-on-a-page.',
      z.object({ page: z.string().describe('The .html file in the project folder') }),
      async ({ page }) => {
        if (viewedAs(page) !== 'page' || !existsSync(join(root, page)))
          throw new Error(`there is no page ${page} in the project folder; pages for the user go into pages/`)
        const { picture, problems } = await studio.photographWhole(page)
        noteMaker(root, page, agentId)
        return `Took ${write(root, `.forelens/pages/${titleOf(page)}.jpg`, picture)}.${problems.length > 0 ? `\nThe page logged:\n${problems.join('\n')}` : ''}`
      },
    ),
    tool(
      'photograph_set',
      "Two stills of a scene's set without its people, or with its extras alone, in black and white, from high in the two corners that see the most of it, into renders/<scene>/. The pictures of the place are painted over them (the reference-pictures skill).",
      z.object({
        scene: z.string(),
        views: z
          .array(z.object({ from: Point, at: Point }))
          .length(2)
          .optional()
          .describe('Where to stand and look, in metres as in the scene file, when the corners chosen by themselves do not show the place well'),
        extras: z
          .literal(true)
          .optional()
          .describe('With the extras of this scene, the people who are on its list of things: for the picture of the state in which they are there'),
      }),
      async ({ scene, views, extras }) => {
        const b = studio.bundle(root, scene)
        const files: string[] = []
        // Another name as soon as the set or the view is another: what was painted over a still can be held against it.
        const mark = createHash('sha256')
          .update(sceneMark(b) + JSON.stringify(views ?? null) + (extras ? 'extras' : ''))
          .digest('hex')
          .slice(0, 8)
        for (const corner of [0, 1] as const) {
          const file = keep(
            `renders/${scene}/set-${corner + 1}-${mark}.jpg`,
            await studio.window({
              kind: 'photographSet',
              root,
              sceneId: scene,
              corner,
              ...(views ? { view: views[corner]! } : {}),
              ...(extras ? { extras } : {}),
            }),
          )
          noteMaker(root, file, agentId, undefined, { stands: standsIn(b) })
          files.push(file)
        }
        return `Took ${files.join(' and ')}. The things of this set, as far as they are in the picture: ${
          Object.entries(b.scene.entities)
            .flatMap(([id, e]) => (e.kind === 'character' && !(extras && isExtra(b, id)) ? [] : [b.names[id] ?? id]))
            .join(', ') || 'none'
        }.`
      },
    ),
    tool(
      'photograph_shot',
      "One still of a scene through a shot's camera at one frame, into renders/<scene>/: what a first or last frame, or any picture of that moment, is painted over, so that everything stands where the scene has it, at its size. It is black and white, since colours of the white model get painted along: say in words what each thing is, by where it is. With `without`, a view of the place alone as this shot sees it. With `over`, a picture made of that moment, or a clip at second `at`, comes back beside the white model, with the outlines of the white model drawn over it in red, so you see what stands elsewhere, is another size or faces another way, and who is in front of what. It costs nothing: do it with every generated frame before a video is made from it, and with every finished clip.",
      z.object({
        scene: z.string(),
        frame: z.number().int().nonnegative(),
        camera: z.string().optional().describe('A camera id; left out, the one on air at that frame'),
        over: z.string().optional().describe('A picture or a clip in the project folder'),
        at: z.number().nonnegative().optional().describe('The second of the clip; left out, its last picture'),
        without: z.array(z.string()).optional().describe('Ids of the people and things to leave out, such as everybody and what they carry'),
      }),
      async ({ scene, frame, camera, over, at, without }) => {
        const b = studio.bundle(root, scene)
        if (frame >= b.scene.lengthFrames) throw new Error(`this scene has ${b.scene.lengthFrames} frames`)
        const strange = without?.filter((id) => !b.scene.entities[id]) ?? []
        if (strange.length > 0) throw new Error(`this scene has no ${strange.join(', ')}; it has ${Object.keys(b.scene.entities).join(', ')}`)
        const bytes = await studio.window({
          kind: 'photographShot',
          root,
          sceneId: scene,
          camera: camera ?? null,
          frame,
          over: over ?? null,
          at: at ?? null,
          ...(without && !over ? { without } : {}),
        })
        const file = keep(
          over
            ? comparedFile(over, mediaOf(over) === 'video' ? at : undefined)
            : `renders/${scene}/${camera ?? 'cut'}-frame-${frame}${without?.length ? `${stays(b, without)}-empty` : ''}.jpg`,
          bytes,
        )
        if (!over && without?.length) noteMaker(root, file, agentId, undefined, { stands: standsIn(b) })
        return over
          ? `Took ${file}. Open it and look: where the red lines and the picture part, or somebody is in front of a thing that covers them in the white model at the left, it is the picture that is wrong.`
          : `Took ${file}.${extrasIn(b, frame, camera, without)}`
      },
    ),
    tool(
      'place_camera',
      'Works out where the camera stands to film a shot of the final cut as one of the shots that come with ForeLens (shots.md of the storyboard skill), round the people as they stand and move in this scene and past what is in the way, and takes six pictures through it. It answers with the camera as the scene file has it; nothing is changed until you write that into the scene. Begin a camera with it and adjust it to the set and the shot; when the user has picked a shot themself, this is the very picture they picked, so keep it.',
      z.object({
        scene: z.string(),
        shot: z.string().describe('The id of a shot of the final cut (shotId)'),
        as: z.enum(SHOT_LIBRARY.filter((s) => s.place).map((s) => s.id)).describe('The id of the shot in shots.md'),
        who: z.string().optional().describe('The id of the person, or of the thing, it is of; left out, whoever is most seen in the shot now'),
        other: z
          .string()
          .optional()
          .describe('In a shot of two, the other one: whose shoulder it is, who is looked at, where a whip pan begins; left out, whoever is nearest'),
      }),
      async ({ scene, shot, as, who, other }) => {
        const b = studio.bundle(root, scene)
        if (!b.cut.shots.some((s) => s.shotId === shot))
          throw new Error(`the final cut has no shot ${shot}; it has ${b.cut.shots.map((s) => s.shotId).join(', ')}`)
        for (const id of [who, other])
          if (id !== undefined && !b.scene.entities[id]) throw new Error(`there is no ${id} in this scene; it has ${Object.keys(b.scene.entities).join(', ')}`)
        const { placed, sheet } = PlacedSchema.parse(
          JSON.parse(
            Buffer.from(
              await studio.window({ kind: 'placeCamera', root, sceneId: scene, shotId: shot, library: as, who: who ?? null, other: other ?? null }),
            ).toString(),
          ),
        )
        if (!placed) throw new Error(`${as} needs ${['over-shoulder', 'face-to-face'].includes(as) ? 'two people' : 'somebody'} in the scene`)
        const file = sheet === null ? null : keep(`renders/${scene}/${shot}-as-${as}.jpg`, Buffer.from(sheet, 'base64'))
        const { behind, camera } = placed
        const used = b.cut.shots.filter((s) => s.cameraId === camera.id)
        return [
          `${as}, of ${placed.who ?? 'the place'}${placed.other && ['over-shoulder', 'face-to-face', 'point-of-view', 'whip-pan'].includes(as) ? ` and ${placed.other}` : ''}.${file ? ` Six pictures from its beginning to its end: ${file}. Look at them.` : ''}`,
          behind.length > 0
            ? `From the best place there is, this still stands in the way: ${behind.join(', ')}. Move it, or choose another shot.`
            : 'Nothing stands in the way.',
          ...(used.length > 1 ? [`Camera ${camera.id} films ${used.map((s) => s.shotId).join(', ')} too: give this shot a camera of its own.`] : []),
          'The camera:',
          JSON.stringify(camera),
        ].join('\n')
      },
    ),
    tool(
      'take_frame',
      'Takes one picture out of a clip of the project, at a second of it or its last one, into renders/frames/: the moment a next shot goes on from. It costs nothing.',
      z.object({
        file: z.string().describe('A video file in the project folder'),
        at: z.number().nonnegative().optional().describe('Seconds; left out, its last picture'),
      }),
      async ({ file, at }) =>
        `Took ${keep(`renders/frames/${basename(file).replace(/\.\w+$/, '')}-${at ?? 'last'}.jpg`, await studio.window({ kind: 'takeFrame', root, file, at: at ?? null }), [file])}.`,
    ),
    tool(
      'take_from_library',
      'Puts the picture of a costume, hat, bag or hairstyle that comes with ForeLens into the project, for `images` when the person who wears it is drawn: on one sheet from the front, the side and the back. Its id, names and words are in costumes.md or hairstyles.md of the art-direction skill. It costs nothing.',
      z.object({ id: z.string().describe('Its id in costumes.md or hairstyles.md') }),
      async ({ id }) => {
        const shelf = (['costume', 'hair'] as const).find((s) => WEAR[s].all.some((x) => x.id === id))
        if (!shelf)
          throw new Error(
            `There is no "${id}". Search costumes.md or hairstyles.md of the art-direction skill for a word of it; the id is the bold word at the start of a line.`,
          )
        const file = keep(`assets/${shelf === 'costume' ? 'costumes' : 'hairstyles'}/${id}.jpg`, await studio.window({ kind: 'wearPicture', shelf, id }))
        return `Took ${file}: ${WEAR[shelf].all.find((x) => x.id === id)!.look}.`
      },
    ),
    tool(
      'library',
      'The asset library the user sees: every character, place and thing of the film with its pictures, the voice of each character, which of them are in use, that is, go into every clip, and the other files, those the user gave and those made here.',
      z.object({}),
      () => [libraryText(readLibrary(loadRecords(root))), registerText(root), sceneOrder(studio, root)].filter(Boolean).join('\n\n'),
    ),
    tool(
      'add_to_library',
      "Keeps the asset library in order, which is your work and not the user's: puts a file of the project folder into it, says who or what a picture shows or whose voice a sound is, corrects that when it is wrong, and says which one is in use. The user looks at everything here and pins notes on what they want different. A picture you drew by code or cut out yourself is looked at by somebody else before it goes into use, which takes a few minutes; what they find severe is mended first. Pictures and clips made with generate are there by themselves.",
      z.object({
        file: z.string().describe('Its path in the project folder'),
        title: z.string().min(1).max(60).describe("What it is, in the user's language"),
        cut_from: z
          .string()
          .optional()
          .describe(
            'For a file you made yourself out of another one of the project, by cropping, resizing or taking a part: that file. Without it nobody can tell where it comes from, and nothing can be made from it',
          ),
        state: z
          .string()
          .optional()
          .describe('How they look or sound in it, when that is not as on their base picture: a state the plan names. generate puts it down by itself'),
        base: z
          .literal(true)
          .optional()
          .describe(
            'This is their base picture, the one everything else of them is drawn from. The first one put in use is it by itself; say it to name one where several are in use, or to exchange it, with `because`',
          ),
        because: z
          .string()
          .min(1)
          .optional()
          .describe(
            'Why another picture becomes the base, or takes the place of one that clips were made from although something is still wrong with it: what the user said, or what is wrong in the old one',
          ),
        shows: z
          .string()
          .optional()
          .describe(
            'The character, place or thing it is a picture of, or the character whose voice it is, named exactly as `library` has it; an empty string when it shows none of them. Left out, that stays as it is',
          ),
        in_use: z
          .boolean()
          .optional()
          .describe(
            'true once you have opened this picture and it is right against the script and the style: from then on it goes into every clip they are in, and takes the place of the one before of the same state; a place in one state keeps a picture from each side it is seen from. false when it is no longer wanted, such as after a note of the user',
          ),
      }),
      async ({ file, ...rest }, signal) => {
        const path = relative(root, resolve(root, file)).split(sep).join('/')
        if (path.startsWith('..') || !existsSync(join(root, path))) throw new Error(`there is no ${file} in the project folder; copy it there first`)
        const made = madeFiles(root)
        const before = made.find((m) => m.file === path)
        const cut = rest.cut_from?.replace(/^\.?\//, '')
        if (cut && !existsSync(join(root, cut))) throw new Error(`there is no ${cut} in the project folder`)
        const library = readLibrary(loadRecords(root))
        const place = placeInLibrary(library, cut ? [...made, { file: path, from: [cut] }] : made, path, rest)
        if (typeof place === 'string') throw new Error(place)
        const { name, out, ...kept } = place
        const rests = out.length > 0 ? madeOutOf(made, out).filter((f) => f !== path) : []
        const over = rests.some((f) => f.endsWith('.mp4'))
        const as = { title: rest.title, shows: name ?? '', cut, anew: kept.base && rest.because, over, because: rest.because }
        const wrong = rest.in_use && name ? await notForUse(root, studio, judge, path, as, agentId) : null
        if (wrong)
          throw new Error(
            `Not put in use: somebody who did not make it looked at it, beside the white model and the pictures in use. Mend it and call this again${over ? `; until then ${out.join(', ')} and the clips made from it stay as they are` : ''}:\n${wrong}`,
          )
        if (cut || (!before && !path.startsWith('assets/'))) noteMaker(root, path, agentId, cut ? [cut] : undefined, { own: true })
        const affected = listedFiles(library, rests)
        studio.addToLibrary(root, {
          file: path,
          title: rest.title,
          ...(rest.shows === undefined ? {} : { shows: rest.shows }),
          ...(rest.in_use === undefined ? {} : { inUse: rest.in_use, out }),
          ...kept,
        })
        const sound = /\.(mp3|wav|m4a)$/i.test(path)
        // A new look of a thing is looked for in every picture that was there before it had one.
        const anew = rest.in_use && kept.base && !sound && baseOf(library, name!) !== path
        let unseen = ''
        const other = anew
          ? await showingOld(root, name!, path, judge, signal).catch((error: unknown) => {
              unseen = error instanceof Error ? error.message : String(error)
              return []
            })
          : []
        const rows = name
          ? [
              // The base picture itself has its new one; its states and views are drawn from that.
              ...out
                .filter((f) => !sound && f !== baseOf(library, name))
                .map((f) => remake(studio, assetOf(library, f)?.state ? `${name} · ${assetOf(library, f)!.state}` : (assetOf(library, f)?.label ?? f), name, f))
                .filter(() => !!kept.base),
              ...other.map((o) => remake(studio, o.name, name, o.file)),
              ...clipsToRemake(root, studio, { files: rests, name }),
            ]
          : []
        if (rests.length > 0 || rows.length > 0) studio.outOfDate(root, rests, true, rows)
        return [
          `${path} is in the asset library${name ? ` as ${sound ? 'the voice' : kept.base ? 'the base picture' : 'a picture'} of ${name}${kept.state ? ` as "${kept.state}"` : ''}` : ''}${rest.in_use ? ', in use' : ''}.`,
          ...(out.length > 0 ? [`No longer in use: ${out.join(', ')}.`] : []),
          ...(rest.in_use === false ? [leftWithout(library, made, path) ?? ''].filter(Boolean) : []),
          ...(affected.length > 0
            ? [
                `Out of date with that, since it was made from what is no longer in use; none of it can be used or joined into the film any more:\n${affected.join('\n')}\nMake again what the film still needs of it, in this order: the pictures, then the clips, scene by scene. Before the first clip, tell the user in a sentence what changed and which scenes are made again because of it.`,
              ]
            : []),
          ...(other.length > 0
            ? [
                `These are in use and show ${name} otherwise than ${path} does; have each made again with ${path} beside it, before any clip that is given them:\n${other.map((o) => `- ${o.file} (${o.name}): ${o.found}`).join('\n')}`,
              ]
            : []),
          ...(unseen ? [`Whether the other pictures in use show ${name} like this could not be looked at (${unseen}): open them yourself and compare.`] : []),
          ...(rows.length > 0 ? [`On the film's task table now, each until it is made again and checked:\n${rows.map((r) => `- ${r.title}`).join('\n')}`] : []),
        ].join('\n')
      },
    ),
    tool(
      'trace',
      'Says where something comes from, step by step back to the base picture, the recording and the words it was made from, and everything that was made from it since, scene by scene. Call it before you change anything: for every note of the user and every fault somebody found, it tells at which step the fault came in, which is where it is mended, and what else rests on that step, which is all made again with it. It costs nothing.',
      z.object({ of: z.string().min(1).describe('A file of the project, the name of a character, place or thing as `library` has it, or a scene id') }),
      ({ of }) => {
        const library = readLibrary(loadRecords(root))
        const made = madeFiles(root)
        const scene = library.scenes.find((s) => s.id === of || s.title === of)
        if (scene)
          return `Made of scene "${scene.title}", and to be looked at when anything in it changes, in the order it was made:\n${listedFiles(library, madeForScene(library, made, scene.id)).join('\n') || '- nothing yet'}`
        const files = [...picturesInUse(library, of), ...voicesInUse(library, of)]
        if (files.length > 0) return files.map((f) => traced(library, made, f)).join('\n\n')
        return traced(library, made, of.replace(/^\.?\//, ''))
      },
    ),
    tool(
      'accept_result',
      'Puts down that the user takes something as it is, although the one who looked at it found it wrong, so that it holds nothing back any more: a picture, clip or sound (`file`), or single points in a prompt that was turned down (`clip` and `point`, one call for each point), which stay taken when the prompt is changed. Only when the user has said so themself; but for what an actor found about themself, the director has the last word and says why in `director_decides`.',
      z.object({
        file: z.string().optional().describe('Its path in the project folder'),
        clip: z.string().optional().describe('The title of the scene whose prompt was turned down, or of the clip when it is of no scene'),
        point: z.string().optional().describe('What the user takes as it is: the thing, what was found about it, and how they want it'),
        user_said: z.string().min(1).optional().describe('What the user said, in their own words'),
        director_decides: z
          .string()
          .min(1)
          .optional()
          .describe(
            'Only from the director, for a `file` that nothing but what an actor found about themself holds back: why it is good for the film as it is',
          ),
      }),
      ({ file: raw, clip, point, user_said, director_decides }) => {
        if (!user_said) {
          if (!director_decides || !raw) throw new Error('say in `user_said` what the user said')
          if (readLibrary(loadRecords(root)).agents.find((a) => a.id === agentId.replace(/\.job-.*$/, ''))?.template !== 'director')
            throw new Error('Only the director decides this. Say what you think in your report.')
          return letGo(root, raw.replace(/^\.?\//, ''), true) ? `${raw} is taken as it is.` : `No actor's look at themself holds ${raw} back.`
        }
        if (clip && point)
          return letGoInWords(root, clip, `${point} (the user: "${user_said}")`)
            ? `Put down. The next review of the prompt of "${clip}" is told.`
            : `No prompt of "${clip}" was judged yet.`
        if (!raw) throw new Error('say in `file` what the user takes as it is, or in `clip` and `point` what in a prompt')
        const file = raw.replace(/^\.?\//, '')
        const old = replacedIn(readLibrary(loadRecords(root)), madeFiles(root), file).length > 0
        if (old) {
          noteMaker(root, file, agentId, undefined, { asIs: true })
          studio.outOfDate(root, [file], false)
        }
        return letGo(root, file) || old ? `${file} is taken as it is.` : `Nothing holds ${file} back.`
      },
    ),
    tool(
      'review_film',
      'Has somebody who took no part in it judge the finished film as a whole, as its first viewer: the joins from scene to scene, whether people, voices, places and style stay the same, sound, music, pace, words on the screen, and whether the story is understood. At the same time every actor looks at the one they play from the first scene to the last, and the audiovisual agent at every place, thing and sound. It judges the finished video that stands in each scene, as the user plays and exports them, and is called once they are all there and each is right by itself; what you mended elsewhere, sound too, is put into its scene with place_real_video first. It takes a few minutes and judges again when a scene has a new video.',
      z.object({
        meant: z
          .array(z.string().min(1))
          .default([])
          .describe('What is meant to be so, each with the reason, such as a character who looks different after ten years'),
      }),
      async ({ meant }, signal) => {
        const scenes = filmFiles(loadRecords(root))
        const without = scenes.filter((s) => !s.file)
        const old = outOfDate(
          root,
          scenes.flatMap((s) => s.file ?? []),
        )
        if (old) throw new Error(old)
        if (scenes.length === 0 || without.length > 0)
          throw new Error(`There is no finished video yet of: ${without.map((s) => s.title).join(', ') || 'any scene'}.`)
        const plan = planIn(loadRecords(root))
        const key = studio.gatewayKey()
        const film: FilmScene[] = []
        for (const [i, s] of scenes.entries()) {
          const file = s.file!
          const seconds = fileSeconds(root, file)
          const last = Math.max(0, seconds - 0.1)
          const moments = [...new Set(Array.from({ length: 9 }, (_, n) => Math.round(((last * n) / 8) * 100) / 100))]
          // The start of every shot, whatever the clip was made from and whenever: one made before its scene was built, or
          // brought by the user, was never held against it.
          const b = studio.bundle(root, s.id)
          const beside: string[] = []
          const shots = Object.keys(b.scene.entities).length > 0 ? resolveSegments(b.cut, b.scene.lengthFrames) : []
          for (const shot of shots) {
            const at = Math.round((shot.startFrame / b.fps) * 100) / 100
            if (at < last)
              beside.push(
                `${keep(comparedFile(file, at), await studio.window({ kind: 'photographShot', root, sceneId: s.id, camera: null, frame: shot.startFrame, over: file, at }))} (${at} s)`,
              )
          }
          const planned = shots.length > 0 ? shots.slice(1).map((x) => x.startFrame / b.fps) : null
          beside.push(...(await cutsIn(root, studio, keep, `renders/looked/film-${i + 1}`, file, planned)))
          film.push({
            beside,
            title: s.title,
            file,
            seconds,
            pictures: await clipSheets(root, studio, keep, `renders/looked/film-${i + 1}`, file, moments),
            heard: key ? await heardIn(root, studio, file, { key, agentId }) : null,
            script: plan.scenes[i]?.script ?? '',
          })
        }
        const [found, theirs] = await Promise.all([
          reviewFilm(root, plan, film, judge, meant, signal),
          asActor ? ownersOnFilm(root, studio, plan, film, meant, asActor, signal) : { open: '', left: '', said: [] },
        ])
        const { seen } = found
        const open = [found.open, theirs.open].filter(Boolean).join('\n')
        const left = [found.left, theirs.left].filter(Boolean).join('\n')
        const blind = seen && `\nThe film as somebody told it who watched it and knew nothing about it; give it to the user in their words:\n${seen}`
        if (!open)
          return `The film holds together.${left ? ` Small things, for the user to know:\n${left}` : ''}${blind && `${blind}\n`} Put it to the user as an awaiting_user row of the task table that shows the film: they play it whole from its card, pin notes on it and agree, or say what to change.`
        return `The film does not hold together yet:\n${open}${blind}\nHave each mended where it comes from by the agent whose work it is, and call review_film again.`
      },
    ),
    tool(
      'list_models',
      "The models ForeLens makes films with, each with its job and its price; there are no others to choose from. A price is the gateway's estimate (what is charged can differ with resolution or reference media); Which way of generating fits which job is in the ways-to-generate skill: read it before you choose. Each model is listed with the files it takes: `images` are references, `image` is the first frame of a video or the picture worked on, `end_image` the last frame, `max_images` a set of related pictures in one call; one that takes none works from words alone. Take the one for the job, then call this again with `model` to read the parameters it takes, their limits and defaults, before you fill in its input.",
      z.object({
        modality: z.enum(['image', 'video', 'audio', 'three_d']).optional(),
        model: z.string().optional().describe('One model id: the answer is its parameters and rules'),
      }),
      async ({ modality, model }) => {
        const models = await listModels()
        const one = models.find((m) => m.id === model)
        if (model)
          return (
            modelProblem(model) ??
            (one
              ? `${one.id} (${one.modality}): ${priceText(one)}\nParameters:\n${JSON.stringify(one.input_schema ?? 'not published')}`
              : `The gateway does not offer ${model} now.`)
          )
        return models
          .filter((m) => Object.hasOwn(FILM_MODELS, m.id) && (!modality || m.modality === modality))
          .map(
            (m) =>
              `${m.id} (${m.modality}; takes ${FILE_INPUTS.filter((name) => m.input_schema?.properties?.[name]).join(', ') || 'words only'}): ${priceText(m)}. For ${FILM_MODELS[m.id]}`,
          )
          .join('\n')
      },
    ),
    tool(
      'take_clip',
      'Takes a stretch out of a clip of the project, with its sound, into renders/clips/: to show these seconds to the user, or, with `silent`, to have their sounds made new. The clip stays as it is. It costs nothing.',
      z.object({
        file: z.string().describe('A video file in the project folder'),
        from: z.number().nonnegative().describe('Seconds'),
        to: z.number().positive().describe('Seconds'),
        silent: z.boolean().default(false).describe('Without its sound, for a model that makes the sound of what is seen'),
      }),
      async ({ file, from, to, silent }) => {
        if (from >= to || to > fileSeconds(root, file) + 0.1)
          throw new Error(`${from} to ${to} s is no stretch of it: it is ${fileSeconds(root, file)} seconds long`)
        const bytes = await studio.window({ kind: 'joinVideos', root, clips: [{ file, from, to }], ownSound: !silent, sounds: [], spoken: [] })
        return `Took ${keep(`renders/clips/${basename(file).replace(/\.\w+$/, '')}-${from}-${to}${silent ? '-silent' : ''}.mp4`, bytes, [file])}: its second 0 is second ${from} of the clip.`
      },
    ),
    tool(
      'take_sound',
      'Takes what is heard in a sound or video file of the project, from one second to another, into a WAV file in audio/: a stretch where a character speaks alone, to be their voice, or the whole sound of a clip, to have it taken apart. It costs nothing.',
      z.object({
        file: z.string().describe('A sound or video file in the project folder'),
        name: z.string().min(1).max(60).describe("What it is, in the user's language; the file is named after it"),
        from: z.number().nonnegative().default(0).describe('Seconds'),
        to: z.number().positive().optional().describe('Seconds; left out, to its end'),
      }),
      async ({ file, name, from, to }) => {
        const out = keep(
          `audio/${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'sound'}-${Date.now()}.wav`,
          await studio.window({ kind: 'takeSound', root, file, from, to: to ?? null }),
          [file],
        )
        return `Took ${out}.`
      },
    ),
    tool(
      'listen',
      'Has a sound or video file of the project listened to, since you cannot hear: you get what is heard, second by second, and how loud it is. Call it for every sound you mixed, cut or laid under a clip before you say that it is mended, and to find out what a noise in a clip is. Whoever listens sees no picture and is not told what it should be, so what makes a noise is their guess, and the loudness is measured. With `from` and `to` only that stretch is listened to, and its seconds count from `from`; take one of a few seconds around what you changed.',
      z.object({
        file: z.string().describe('A sound or video file in the project folder'),
        from: z.number().nonnegative().default(0).describe('Seconds'),
        to: z.number().positive().optional().describe('Seconds; left out, to its end'),
      }),
      async ({ file, from, to }) => {
        const key = studio.gatewayKey()
        if (!key) throw new Error('Nobody can listen without the Orime Token API key; the user puts it in under Settings.')
        return (await heardIn(root, studio, file, { key, agentId }, { from, to: to ?? null })) ?? `There is no sound in ${file}.`
      },
    ),
    tool(
      'place_real_video',
      "Joins the clips of a scene made shot by shot, generated or rendered by code, in the order of its shots, into the scene's real video and shows it as the scene's newest finished version (the finished view, 成品, and the film). The clips keep their own sound; `sounds` lays more under it, such as music that runs on over the cuts or an effect that is missing. ForeLens makes the clips equally loud by their voices, takes the clicks off the joins and turns music down while a line of the timeline is said. One whole MP4 by itself, with no `sounds`, is placed exactly as it is, picture and sound. The voices-and-sound skill says when.",
      z.object({
        scene: z.string(),
        clips: z
          .array(
            z.union([
              z.string(),
              z.object({
                file: z.string(),
                from: z.number().nonnegative().optional().describe('Seconds of the clip; left out, its beginning'),
                to: z.number().positive().optional().describe('Seconds of the clip; left out, its end'),
              }),
            ]),
          )
          .min(1)
          .describe('Files in the project folder, in shot order; as an object, only that part of the clip is used'),
        sounds: z
          .array(
            z.object({
              file: z.string().describe('A sound or video file in the project folder'),
              at: z.number().nonnegative().default(0).describe('The second of the finished video it starts at'),
              volume: z.number().min(0).max(4).default(1).describe('How loud: 1 as it is, 0.5 half; of music, how loud where nobody speaks'),
              music: z.boolean().default(false).describe('true for music: it goes down by itself under every line and comes back after it'),
              voice: z.boolean().optional().describe('true for words spoken by somebody, such as a narrator or a line recorded anew'),
            }),
          )
          .default([]),
        own_sound: z
          .boolean()
          .default(true)
          .describe("false: the clips' own sound is left out, when `sounds` holds the parts of it that stay (its voices and effects without its music)"),
      }),
      async ({ scene, clips, sounds, own_sound }) => {
        const b = studio.bundle(root, scene)
        const outside = clips.map((c) => (typeof c === 'string' ? c : c.file)).find((f) => new RegExp(`^(\\./)?${OUTSIDE_DIR}/`).test(f))
        if (outside) throw new Error(`${outside} was made by an outside tool. The film's clips are made with generate and the render tools of ForeLens.`)
        const old = outOfDate(root, [...clips.map((c) => (typeof c === 'string' ? c : c.file)), ...sounds.map((x) => x.file)])
        if (old) throw new Error(old)
        const inside = joinsInside(root, scene, b, clips)
        if (inside) throw new Error(inside)
        const joined = { clips: clips.map((c) => (typeof c === 'string' ? { file: c } : c)), ownSound: own_sound, sounds }
        const bytes = await studio.window({
          kind: 'joinVideos',
          root,
          ...joined,
          spoken: spokenSpans(b.sounds, b.fps),
        })
        const file = keep(`renders/${scene}/real-${Date.now()}.mp4`, bytes, [
          ...clips.map((c) => (typeof c === 'string' ? c : c.file)),
          ...sounds.map((x) => x.file),
        ])
        const plain = <T extends { file: string }>(all: T[]): T[] => all.map((x) => ({ ...x, file: x.file.replace(/^\.?\//, '') }))
        noteMaker(root, file, agentId, undefined, { joined: { ...joined, clips: plain(joined.clips), sounds: plain(sounds) } })
        const called = readLibrary(loadRecords(root)).scenes.find((s) => s.id === scene)?.title ?? scene
        studio.addToLibrary(root, { file, title: `${studio.text('made.real')} · ${called}`, scenes: [scene] })
        studio.realVideo(root, scene, file)
        return `Placed ${file} as the real video of scene ${scene}.`
      },
    ),
  ]
  return [
    ...tools,
    registerTool(root, keep),
    takeApart(root, studio, keep),
    subtitleTool(root, studio),
    ...(make ? [generateTool(root, studio, judge, keep, make, asActor)] : []),
  ]
}
