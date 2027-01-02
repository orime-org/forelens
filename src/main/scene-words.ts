import { ACTS } from '../shared/acts.js'
import { join } from 'node:path'
import { z } from 'zod'
import { colorName, colorsOf } from '../shared/entity-colors.js'
import { LOOKS } from '../shared/look.js'
import { PlaceFileSchema, PrefabSchema, SceneFileSchema, isExtra, type SceneBundle } from '../shared/scene-file.js'
import { checkPhysics } from './physics-check.js'
import { wavSeconds } from './voice.js'
import type { Studio } from './studio.js'

// What the white-model player shows, so an agent plans a scene for it without reading ForeLens's own program.
export const HOW_SCENES_ARE_DRAWN = [
  'How ForeLens draws a scene (the white model):',
  '- The user watches the preview: people walk, run, sit, crouch, lie and talk as they are told to, a hand goes to what it reaches for, holds or works on, and ordinary things look like what they are, lit by the scene\'s "lights". The white-model and depth videos record_video makes for the video model show the same places, paths, timing and cameras with a person as a pillar with a long beak pointing where they face, since a video model copies the stiff motion of a figure with limbs, and a thing in its real form in one colour, so that a chair shows where its back is. Either way a person is as tall as the prefab and its clips make them (walk, sit, read, stand…). Place and move the character, and never build a body out of props.',
  '- Besides the clips of their prefab, everybody can do the following, each written as a play_clip with that name; the prefab needs no entry for it. In the preview the body does it; in the white model only whoever goes down or up changes height, so what is done still belongs in the words of the clip. ' +
    Object.entries(ACTS)
      .map(
        ([name, { words, seconds, ...act }]) =>
          `"${name}": ${words} (${'loops' in act ? 'goes on for its "frames"' : `${seconds} s`}${'lands' in act ? `, lands after ${act.lands} s` : ''})`,
      )
      .join('; ') +
    '. Those that go to the floor last until the next clip that gets the person up. All the others leave the way the person stands, walks or sits as it is: somebody talks on the phone while a "go" takes them along, and drinks after "sit" without getting up. What is attached to a hand goes where that hand goes.',
  '- A blow and the one who takes it, or a throw and the thing that flies, meet on one frame: start the "get-hit", "knocked-down" or "fall" of the other person within the "punch" or the "swing", or end the "attach" of the thing within the "throw" and give it "move" keys along its flight from there. The preview lets the fist arrive, or the hand open, on just that frame. The two who fight stand 0.7 to 0.8 m apart, and whoever falls lies on the back with the head up to 1.5 m behind the place they stood on, so keep that free.',
  '- When a clip with its own height starts (clipHeights, such as sit), the body lowers or rises to it smoothly over the first second of the clip. That height is measured from the floor: a person sitting on something keeps the y they walk at and overlaps the seat named in the clip\'s "on". Raising them by the seat\'s height shows them standing on it. What they wear or carry on their body goes down with them.',
  '- Sitting down, lying down and getting up are one clip each, with "on" naming the thing and its point: ForeLens works out all of it, the way to the front of the seat and round it, the turn of the back towards it, coming down onto it, and on getting up the way forward off it. Write no "go" or "move" for any of that, and leave room in front of a seat for someone to stand (0.35 m), as one pulls a chair out from a table.',
  '- A thing never moves by itself: its "go" or "move" names in "by" who moves it, with which hands, and at which point of the thing (a handle, a backrest, a rim). ForeLens puts the hand there from the first frame the thing moves to the last; the person has to be there by then, within reach, so the movement starts "after" their way there. The one who moves it goes along with it when it goes further than an arm. For a machine (an automatic door, a door closer, a fan), leave "by" out and give the reason in "waivers".',
  "- A prop is its prefab's size, facing +Z; its states and attachments (held in a hand, put on a table) are drawn. A prefab whose name ends in one of these words (reading-chair, lobby-table) is drawn as one, any size: " +
    LOOKS.join(', ') +
    '. Any other is a block; "look" in the prefab names one of them for a prefab called something else. "glass": true in a prefab makes a pane of it, such as a glass door: who stands behind it is seen. A door is drawn with one handle on each side, at its point "handle" when the prefab has one, so build none for it. A point lies on one side of a thing: a hand that takes a door on both sides, one after the other, needs a point for each ("handle", "handle-inside").',
  '- To attach a thing to another does not hold it up: with nothing under it, it is reported as hanging. Put it where a thing would stay if it were let go there, on the seat, the table or the floor. What does hang (a coat on a hook, a lid on its hinge, a bag whose long strap goes over the back) needs that part in the look of both things, on their base pictures too, and a waiver that names it, which somebody who did not build the scene judges.\n' +
    '- A thing that is attached stays on that point until its next attach or its attach\'s "endFrame", whatever its own moves say; from then on it is where its last "move" key puts it, or at its start position when it has none. To put a thing down, attach it to a point of what it is put on (such as a table\'s "top"), or give the attach an "endFrame" and a "move" key at that frame where the thing then lies. The "frame" of a move key is counted from the start of the scene.',
  '- A model listed in "models" (.glb) is drawn as its geometry, fixed where it is placed: its own animations do not play and tracks cannot move it. Something that has to move is an entity.',
  '- "lights" light the preview, so the user sees the scene in the mood agreed for the film: set them from the scene\'s light in your instructions, usually one "ambient", a "sun" (daylight, moonlight) or a "spot" through a window, and a "lamp" at each fitting that is on. One that goes out, comes on or is dimmed in the scene has the frame and its new brightness in "changes", the frame at which the hand moves the switch. With none, the preview is lit by soft daylight. The white-model video is always lit evenly, so the light still belongs in the prompt and the reference pictures the real video is generated from; a fitting that is seen is also a prop, such as a lamp or a lit sign.',
  '- Ground listed in "soft" (snow, mud, sand) keeps what goes over it: a print for each step of everybody who walks there, a line for the wheels of a bicycle, a car or a prop whose prefab has "wheels", each from the frame it is made, and those of the scenes played earlier in the same place from the first frame on. They follow from who goes where, also over what a cut leaves out, so none is ever written.',
  '- A camera that moves (orbit, push in, pull out, pan, crane, follow, zoom) is one camera with "moves": [{"frame", "position", "target", "focalLength" (only where the lens changes)}, …], at least two, frames going up on the scene\'s own count. It passes smoothly through them and holds still before the first and after the last; an arc wants a key every 30 to 45 degrees. "position" and "target" are still given and are where the first key is. One continuous move is one camera and one shot: the storyboard shows a card and the preview a thumbnail for each.',
  '- A camera without "handheld" is on a tripod or a track, perfectly steady. "handheld" adds the movement of real hands, recorded, to its place and its moves: "still" (somebody who stands and holds it, hardly more than breath), "walking", "running", "riding" (in a car, on a bike), "searching" (nervous, looking about, the most). Give it only where the plan has the shot carried by hand, and never as key frames of your own; the video follows it.',
  '- "roll" on a camera leans the whole picture by so many degrees, -45 to 45; above 0 the horizon falls to the right. It stays the same all through that camera. Give it only where the plan has the picture lean.',
  '- "sounds" is what is heard, each on its track (dialogue, narration, sfx, music), starting at "startFrame" or "with"/"after" an action. A line of dialogue or narration is {"id", "track", "speaker" (as named in the script; left out for a narrator), "voice" ("female" or "male"), "text" (the exact words of the script), "startFrame"}: the timeline shows the words, and ForeLens reads them out in a stand-in voice of the computer, at no cost, as soon as the file is saved. "file" is for a recorded or generated clip, copied into audio/ (.wav, .mp3, .m4a, .flac, .ogg; letters, digits, - and _ in its name). A line keeps its "text" beside its "file"; when the words change, take the "file" out so the new words are heard.',
  "- The scene file, this tool, check_scene and record_video are everything needed to build and check a scene; ForeLens's own program files are not part of the project.",
].join('\n')

// Every field a scene file and a prefab file may hold, from the same rules the files are read by.
const fields = (schema: z.ZodType): string => JSON.stringify(z.toJSONSchema(schema, { io: 'input' })).replaceAll(',"maximum":9007199254740991', '')
export const sceneFields = (): string =>
  `Every field of a scene file (JSON Schema):\n${fields(SceneFileSchema)}\n\nEvery field of a prefab file, world/prefabs/<name>.json (JSON Schema; "size" is width, height and depth in metres):\n${fields(PrefabSchema)}\n\nEvery field of a place file, world/places/<place>.json (JSON Schema):\n${fields(PlaceFileSchema)}`

// When every action with an id takes place, worked out from what it starts after and how fast it goes.
export function actionFrames(b: SceneBundle): string {
  const lines = Object.entries(b.written.scene.tracks).flatMap(([entity, track]) => {
    const timed = track.flatMap((o) =>
      o.id && b.spans[o.id] ? [`${o.id} (${o.op}) ${b.spans[o.id]!.startFrame}-${Math.max(b.spans[o.id]!.startFrame, b.spans[o.id]!.endFrame - 1)}`] : [],
    )
    return timed.length > 0 ? [`- ${entity}: ${timed.join(', ')}`] : []
  })
  return lines.length > 0 ? ['Actions, in frames:', ...lines].join('\n') : 'Actions: none with an id.'
}

// The people and things of a scene by the colour they have in its white-model video, for the prompt to say who is who.
export function whoIsWhichColor(b: SceneBundle): string {
  const ids = Object.keys(b.scene.entities)
  const colors = colorsOf(b.scene.entities)
  const extras = ids.filter((id) => isExtra(b, id))
  return [
    ...ids.flatMap((id) => {
      if (extras.includes(id)) return []
      const person = b.scene.entities[id]!.kind === 'character'
      return `${colorName(colors[id]!)} ${person ? 'pillar' : 'shape'}: ${b.names[id] ?? id}`
    }),
    ...(extras.length > 0 ? [`${extras.length} grey pillars: the extras`] : []),
  ].join('; ')
}

// The people of a scene whose name is not that of a character with an actor: the user would see them under another name
// than in the list of actors. Empty when there are none.
export function strangers(b: SceneBundle, records: unknown): string {
  const { agents } = z
    .object({ agents: z.array(z.object({ boundEntityId: z.string().optional() })) })
    .catch({ agents: [] })
    .parse(records)
  const cast = agents.flatMap((a) => a.boundEntityId ?? [])
  const unknown = Object.keys(b.scene.entities).filter(
    (id) => b.scene.entities[id]!.kind === 'character' && !isExtra(b, id) && !cast.includes(id) && !cast.includes(b.names[id]!),
  )
  if (cast.length === 0 || unknown.length === 0) return ''
  return `Names: ${unknown.map((id) => `"${b.names[id]}" (${id})`).join(', ')} ${unknown.length > 1 ? 'are' : 'is'} not the name of a character with an actor, who are: ${cast.join(', ')}. If one of these is meant, set the entity's "name" to exactly that, in the same script and spelling: it is how ForeLens finds the actor and the name the user reads above the person's head. Someone without an actor, such as a passer-by, keeps a name in the language of the script.\n`
}

// The movements the user is shown as problems on the timeline, with how to settle each.
export function motionProblems(b: SceneBundle, text: Studio['text']): string {
  const open = checkPhysics(b).problems.filter((p) => !p.waiver)
  if (open.length === 0) return 'Movement: no problems.'
  const name = (id: string): string => (b.names[id] ? `${b.names[id]} (${id})` : id)
  const lines = open.map((p) => {
    const round = (n: number | undefined): number => Math.round((n ?? 0) * 100) / 100
    const values = {
      measured: round(p.measured),
      limit: round(p.limit),
      limitMin: round(p.limitMin),
      clip: p.clip ?? '',
      other: p.otherId ? name(p.otherId) : '',
    }
    return `- ${name(p.entityId)}, frames ${p.startFrame}-${p.endFrame}, rule "${p.rule}": ${text(`physics.rule.${p.detail}`)}. ${text(`physics.found.${p.detail}`, values)}. ${text(`physics.limit.${p.detail}`, values)}`
  })
  return [
    `Movement: ${open.length} problems, which the user sees marked on the timeline:`,
    ...lines,
    'Fix the ones that are mistakes. For what is meant (an automatic door, a machine, a person sinking into a cushion), add the reason to the scene file\'s "waivers": {"id", "rule", "entityId", "opId" (the action it is about), "startFrame", "endFrame", "reason" in the user\'s language}.',
  ].join('\n')
}

// Every line as it is heard: when, how long, and what does not fit.
export async function spokenLines(b: SceneBundle, root: string, studio: Studio): Promise<string> {
  const lines = await Promise.all(
    b.sounds.flatMap((s) => {
      if (s.track !== 'dialogue' && s.track !== 'narration') return []
      return [
        (async () => {
          const seconds = await (
            s.file ? wavSeconds(join(root, 'audio', s.file)) : studio.speak(root, { text: s.text!, speaker: s.speaker, voice: s.voice }).then(wavSeconds)
          ).catch((e: unknown) => String(e))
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
      const over = lines
        .slice(0, i)
        .filter((l) => l.end !== null && l.end > s.startFrame)
        .map((l) => l.s.id)
      return `- ${s.id} (${s.track}${s.speaker ? `, ${s.speaker}` : ''}) ${end === null ? `from frame ${s.startFrame}, length not known${typeof seconds === 'string' ? `: ${seconds}` : ''}` : `frames ${s.startFrame}-${end - 1}`}${s.file ? '' : ', stand-in voice'}: ${s.text ?? s.file}${end !== null && end > b.scene.lengthFrames ? ` — CUT OFF: the scene ends at frame ${b.scene.lengthFrames}` : ''}${over.length > 0 ? ` — starts while ${over.join(', ')} is still being said` : ''}`
    }),
  ].join('\n')
}
