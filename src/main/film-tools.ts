import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import type { AskUser, Answer } from '../shared/ask-user.js'
import type { SceneBundle } from '../shared/scene-file.js'
import { checkPhysics } from './physics-check.js'
import { clipSeconds, listModels, priceOf, priceText, submitTask, usd, type GatewayModel } from './gateway.js'
import type { Tool } from './agent-tools.js'
import { wavSeconds, type SpokenLine } from './voice.js'

// What the film tools need from the app: the open project's scenes, the window (it renders and encodes video), the
// gateway key and the interface text.
export interface Studio {
  // The scene as the 3D view shows it; throws with what is wrong in its file.
  bundle(root: string, sceneId: string): SceneBundle
  // A complete scene file to learn the format from.
  sceneExample(): string
  window(request: { kind: 'recordVideo'; root: string; sceneId: string; camera: string | null; depth: boolean } | { kind: 'joinVideos'; root: string; clips: string[] }): Promise<Uint8Array>
  gatewayKey(): string | null
  // The file a line without one is read out from, by the computer's own voice.
  speak(root: string, line: SpokenLine): Promise<string>
  text(key: string, values?: Record<string, string | number>): string
  // A real video of a scene is ready: the window shows it as the scene's newest finished version. null: none is coming
  // any more, so the scene stops saying that one is being generated.
  realVideo(root: string, sceneId: string, file: string | null): void
}

const tool = <T extends z.ZodType>(name: string, description: string, args: T, run: (a: z.infer<T>) => Promise<string> | string): Tool => ({
  name,
  description,
  inputSchema: z.toJSONSchema(args),
  run: async (raw) => {
    const parsed = args.safeParse(raw)
    if (!parsed.success) return { text: z.prettifyError(parsed.error), error: true }
    return { text: await run(parsed.data) }
  },
})

// The price on the card the user confirms: for the resolution asked for, and the whole clip when its length is known.
const UNITS = ['per_second', 'per_request', 'per_image', 'per_1k_chars', 'per_token']
function shownPrice(model: GatewayModel, input: Record<string, unknown>, seconds: number, studio: Studio): string {
  const found = priceOf(model, input)
  if (!found) return '?'
  const unit = model.pricing?.unit ?? ''
  const price =
    unit === 'per_second' && seconds > 0
      ? studio.text('gen.price.estimate', { total: (found.price * seconds).toFixed(2), perSecond: usd(found.price), seconds: String(seconds) })
      : UNITS.includes(unit)
        ? studio.text(`gen.price.${unit}`, { price: usd(found.price) })
        : `$${usd(found.price)} ${unit}`.trim()
  return [found.resolution, price].filter(Boolean).join(' · ')
}

const write = (root: string, file: string, bytes: Uint8Array): string => {
  mkdirSync(dirname(join(root, file)), { recursive: true })
  writeFileSync(join(root, file), bytes)
  return file
}

// What the white-model player shows, so an agent plans a scene for it without reading ForeLens's own program.
const HOW_SCENES_ARE_DRAWN = [
  'How ForeLens draws a scene (the white model):',
  '- A character is drawn as a plain figure in the preview the user watches, and as a pillar with a long beak pointing where it faces in the white-model and depth videos record_video makes for the video model, since a video model copies the stiff motion of a figure with limbs. Either way it is as tall as its prefab, its clips (walk, sit, read, stand…) move it and change its height, and nothing moves its arms or legs. The white model shows who stands where, faces where and moves when: place and move the character, and never build a body out of props.',
  '- When a clip with its own height starts (clipHeights, such as sit), the body lowers or rises to it smoothly over the first second of the clip. That height is measured from the floor: a person sitting on something keeps the y they walk at and overlaps the seat named in the clip\'s "on". Raising them by the seat\'s height shows them standing on it.',
  '- A prop is a box of its prefab\'s size; its states and attachments (held in a hand, put on a table) are drawn.',
  '- A model listed in "models" (.glb) is drawn as its geometry, fixed where it is placed: its own animations do not play and tracks cannot move it. Something that has to move is an entity.',
  '- A camera that moves (orbit, push in, pull out, pan, crane, follow, zoom) is one camera with "moves": [{"frame", "position", "target", "focalLength" (only where the lens changes)}, …], at least two, frames going up on the scene\'s own count. It passes smoothly through them and holds still before the first and after the last; an arc wants a key every 30 to 45 degrees. "position" and "target" are still given and are where the first key is. One continuous move is one camera and one shot: the storyboard shows a card and the preview a thumbnail for each.',
  '- "sounds" is what is heard, each on its track (dialogue, narration, sfx, music), starting at "startFrame" or "with"/"after" an action. A line of dialogue or narration is {"id", "track", "speaker" (as named in the script; left out for a narrator), "voice" ("female" or "male"), "text" (the exact words of the script), "startFrame"}: the timeline shows the words, and ForeLens reads them out in a stand-in voice of the computer, at no cost, as soon as the file is saved. "file" is for a recorded or generated clip, copied into audio/ (.wav, .mp3, .m4a, .flac, .ogg; letters, digits, - and _ in its name). A line keeps its "text" beside its "file"; when the words change, take the "file" out so the new words are heard.',
  '- The scene file, this tool, check_scene and record_video are everything needed to build and check a scene; ForeLens\'s own program files are not part of the project.',
].join('\n')

// The movements the user is shown as problems on the timeline, with how to settle each.
function motionProblems(b: SceneBundle, text: Studio['text']): string {
  const open = checkPhysics(b).problems.filter((p) => !p.waiver)
  if (open.length === 0) return 'Movement: no problems.'
  const name = (id: string): string => (b.names[id] ? `${b.names[id]} (${id})` : id)
  const lines = open.map((p) => {
    const round = (n: number | undefined): number => Math.round((n ?? 0) * 100) / 100
    const values = { measured: round(p.measured), limit: round(p.limit), limitMin: round(p.limitMin), clip: p.clip ?? '', other: p.otherId ? name(p.otherId) : '' }
    return `- ${name(p.entityId)}, frames ${p.startFrame}-${p.endFrame}, rule "${p.rule}": ${text(`physics.rule.${p.detail}`)}. ${text(`physics.found.${p.detail}`, values)}. ${text(`physics.limit.${p.detail}`, values)}`
  })
  return [
    `Movement: ${open.length} problems, which the user sees marked on the timeline:`,
    ...lines,
    'Fix the ones that are mistakes. For what is meant (an automatic door, a machine, a person sinking into a cushion), add the reason to the scene file\'s "waivers": {"id", "rule", "entityId", "opId" (the action it is about), "startFrame", "endFrame", "reason" in the user\'s language}.',
  ].join('\n')
}

// Every line as it is heard: when, how long, and what does not fit.
async function spokenLines(b: SceneBundle, root: string, studio: Studio): Promise<string> {
  const lines = await Promise.all(
    b.sounds.flatMap((s) => {
      if (s.track !== 'dialogue' && s.track !== 'narration') return []
      return [
        (async () => {
          const seconds = await (s.file ? wavSeconds(join(root, 'audio', s.file)) : studio.speak(root, { text: s.text!, speaker: s.speaker, voice: s.voice }).then(wavSeconds)).catch((e: unknown) => String(e))
          return { s, seconds, end: typeof seconds === 'number' ? s.startFrame + Math.ceil(seconds * b.fps) : null }
        })(),
      ]
    }),
  )
  if (lines.length === 0) return 'Lines: none on the timeline; the dialogue and narration of the script belong there.'
  lines.sort((x, y) => x.s.startFrame - y.s.startFrame)
  return [
    'Lines:',
    ...lines.map(({ s, seconds, end }, i) => {
      const over = lines.slice(0, i).filter((l) => l.end !== null && l.end > s.startFrame).map((l) => l.s.id)
      return `- ${s.id} (${s.track}${s.speaker ? `, ${s.speaker}` : ''}) ${end === null ? `from frame ${s.startFrame}, length not known${typeof seconds === 'string' ? `: ${seconds}` : ''}` : `frames ${s.startFrame}-${end - 1}`}${s.file ? '' : ', stand-in voice'}: ${s.text ?? s.file}${end !== null && end > b.scene.lengthFrames ? ` — CUT OFF: the scene ends at frame ${b.scene.lengthFrames}` : ''}${over.length > 0 ? ` — starts while ${over.join(', ')} is still being said` : ''}`
    }),
  ].join('\n')
}

// The tools of an agent that shoots and makes: `ask` is left out for a background job, which cannot ask the user and
// so cannot start paid generation.
export function filmTools(root: string, studio: Studio, follow: (key: string, id: string, title: string, scene?: string) => void, ask?: (card: AskUser) => Promise<Answer>): Tool[] {
  const tools: Tool[] = [
    tool('scene_format', 'How ForeLens draws a scene, and a complete scene file (a sample scene with people, props, actions on tracks, cameras and an edit version) to learn the format of scenes/<scene id>/scene.json from.', z.object({}), () => `${HOW_SCENES_ARE_DRAWN}\n\nA complete scene file:\n${studio.sceneExample()}`),
    tool(
      'check_scene',
      'Reads a scene file as the 3D view does and says what is wrong with it, or sums it up: length, cameras, the shots of the final cut with their frames, the spoken lines with how long each takes, and the movements the user is shown as problems. Run it after every change to a scene file.',
      z.object({ scene: z.string().describe('The scene id') }),
      async ({ scene }) => {
        const b = studio.bundle(root, scene)
        const shots = b.cut.shots.map((s, i) => `${s.shotId} (camera ${s.cameraId}) frames ${s.startFrame}-${(b.cut.shots[i + 1]?.startFrame ?? b.scene.lengthFrames) - 1}`)
        return `Scene ${scene} is valid: ${b.scene.lengthFrames} frames at ${b.fps} fps, ${b.width}x${b.height}. Cameras: ${b.cameras.map((c) => (c.moves ? `${c.id} (moves, frames ${c.moves[0]!.frame}-${c.moves.at(-1)!.frame})` : c.id)).join(', ') || 'none'}. Final cut shots:\n${shots.join('\n')}\n${await spokenLines(b, root, studio)}\n${motionProblems(b, studio.text)}`
      },
    ),
    tool(
      'record_video',
      'Records a scene as white-model video or depth video (near is white, far is black), through one camera or along the final cut, into renders/<scene>/. These videos are what the real video is generated from.',
      z.object({ scene: z.string(), camera: z.string().optional().describe('A camera id; left out, the final cut'), kind: z.enum(['white', 'depth']) }),
      async ({ scene, camera, kind }) => {
        const bytes = await studio.window({ kind: 'recordVideo', root, sceneId: scene, camera: camera ?? null, depth: kind === 'depth' })
        return `Recorded ${write(root, `renders/${scene}/${camera ?? 'cut'}-${kind}.mp4`, bytes)}`
      },
    ),
    tool(
      'list_models',
      'The image, video and audio models available through the gateway, with their prices. A price is the gateway\'s estimate (what is charged can differ with resolution or reference media); it is what the user is shown when generate asks them to confirm, and the user decides with it. Pick the model that fits the job; a model\'s parameters are checked when the task is submitted, and a refusal names what was wrong.',
      z.object({ modality: z.enum(['image', 'video', 'audio', 'three_d']).optional() }),
      async ({ modality }) =>
        (await listModels())
          .filter((m) => m.modality !== 'chat' && (!modality || m.modality === modality))
          .map((m) => `${m.id} (${m.modality}): ${priceText(m)}`)
          .join('\n'),
    ),
    tool(
      'place_real_video',
      'Joins the generated clips of a scene made shot by shot, in the order of its shots, into the scene\'s real video and shows it as the scene\'s newest finished version (the 成片 view and the film).',
      z.object({ scene: z.string(), clips: z.array(z.string()).min(1).describe('Files in the project folder, in shot order') }),
      async ({ scene, clips }) => {
        const bytes = await studio.window({ kind: 'joinVideos', root, clips })
        const file = write(root, `renders/${scene}/real-${Date.now()}.mp4`, bytes)
        studio.realVideo(root, scene, file)
        return `Placed ${file} as the real video of scene ${scene}.`
      },
    ),
  ]
  if (!ask) return tools
  return [
    ...tools,
    tool(
      'generate',
      'Generates with a model of the gateway: images, video, audio. The user is asked to confirm the model and its estimated price first (for the resolution and options in the input; per-second prices are multiplied by its duration, or by `seconds`); calling it is how the user gets to decide, so call it once the input is ready, one call per clip. Files in the input may be given as paths in the project folder (renders/…, generated/…, models/…); they are uploaded for the model. ' +
        'The task runs in the background and its report, naming the files saved under generated/, comes back to you as a new message once your reply has ended: do not wait for it in this one.',
      z.object({ title: z.string().min(1).max(60).describe('What is generated, in the user\'s language'), model: z.string().min(1), input: z.record(z.string(), z.unknown()).describe('The model\'s parameters, e.g. prompt, duration, resolution, images, videos'), scene: z.string().optional().describe('The scene id, when this one clip is the whole real video of that scene: ForeLens puts it in the scene as its newest finished version as soon as it is done. Left out for one shot of several, a picture or a sound'), seconds: z.number().positive().optional().describe('How long the clip will be, when the input has no duration and names no local reference video') }),
      async ({ title, model, input, seconds, scene }) => {
        if (scene) studio.bundle(root, scene)
        const key = studio.gatewayKey()
        if (!key) return studio.text('gen.noKey')
        const listed = (await listModels()).find((m) => m.id === model)
        const price = listed ? shownPrice(listed, input, clipSeconds(root, listed, input) || (seconds ?? 0), studio) : '?'
        const yes = studio.text('gen.confirm.yes')
        const answers = await ask({ questions: [{ header: studio.text('gen.confirm.header'), question: studio.text('gen.confirm.question', { title, model, price }).slice(0, 200), multiSelect: false, options: [{ label: yes }, { label: studio.text('gen.confirm.no') }] }] })
        if (scene && !answers[0]?.selected.includes(yes)) studio.realVideo(root, scene, null)
        if (!answers[0]?.selected.includes(yes)) return `The user did not confirm generating "${title}". ${answers[0]?.other ? `They said: ${answers[0].other}` : ''}`
        const id = await submitTask(root, key, model, input)
        follow(key, id, title, scene)
        return `Submitted as task ${id}; the files come back to you when it is done. Tell the user what is being generated.`
      },
    ),
  ]
}
