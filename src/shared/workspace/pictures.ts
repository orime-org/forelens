import { z } from 'zod'
import { ActingSchema, AssetSchema, ScriptSchema, type Asset } from './records.js'

// The pictures and voices that keep people and places the same from clip to clip: which there are, whose they are, and
// which the user has agreed to. Read by the window for the library and by the main process before a video is generated.

// Who or what a picture is of, as the script names them; null for a file nobody has given a name.
export const subjectOf = (a: Pick<Asset, 'name' | 'source' | 'owner' | 'label'>): string | null => a.name ?? (a.source === 'needed' && a.owner === null ? a.label.split(': ')[0]! : null)

// The project file a media address stands for.
export const fileOf = (url: string): string => decodeURIComponent(new URL(url).pathname).replace(/^\/+/, '')

export const fileAddress = (path: string): string => `forelens-file://project/${path.split('/').map(encodeURIComponent).join('/')}`

const KeptSchema = z.object({
  scenes: z.array(z.object({ id: z.string(), title: z.string(), set: z.object({ name: z.string() }).nullable(), acting: z.array(ActingSchema).optional().catch(undefined) })),
  script: ScriptSchema,
  assets: z.array(AssetSchema),
  agents: z.array(z.object({ boundEntityId: z.string().optional() })),
})
export type Library = z.infer<typeof KeptSchema>
export const readLibrary = (records: unknown): Library => {
  const kept = KeptSchema.safeParse(records)
  return kept.success ? kept.data : { scenes: [], script: { sections: [] }, assets: [], agents: [] }
}

export const isPlace = (library: Pick<Library, 'scenes' | 'assets'>, name: string): boolean => library.scenes.some((s) => s.set?.name === name) || library.assets.some((a) => a.kind === 'location' && subjectOf(a) === name)
export const isCharacter = (library: Pick<Library, 'agents'>, name: string): boolean => library.agents.some((a) => a.boundEntityId === name)

const picturesOf = (library: Library, name: string): Asset[] => library.assets.filter((a) => subjectOf(a) === name && a.url && a.media === 'image')
export const agreedPictures = (library: Library, name: string): string[] => picturesOf(library, name).flatMap((a) => (a.step === 'ready' ? [fileOf(a.url!)] : []))

const voicesOf = (library: Library, name: string): Asset[] => library.assets.filter((a) => subjectOf(a) === name && a.url && a.media === 'audio')
export const agreedVoices = (library: Library, name: string): string[] => voicesOf(library, name).flatMap((a) => (a.step === 'ready' ? [fileOf(a.url!)] : []))

const nameIn = (block: string): string => block.replace(/[(（].*$/, '').trim()

// The characters with a line in these scenes; with a prompt, only those of whose lines it holds a sentence.
// ponytail: a line put in other words goes unseen; have the agent name the speakers when crews reword lines.
export function speakersIn(library: Library, sceneIds: string[], prompt?: string): string[] {
  const letters = (text: string): string => text.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
  const said = prompt === undefined ? null : letters(prompt)
  const speakers = new Set<string>()
  for (const section of library.script.sections) {
    if (section.sceneId === null || !sceneIds.includes(section.sceneId)) continue
    let name = ''
    for (const block of section.blocks) {
      if (block.type === 'character') name = nameIn(block.text)
      if (block.type !== 'dialogue' || !isCharacter(library, name)) continue
      const sentences = block.text.replace(/^\s*[(（][^)）]*[)）]/, '').split(/[.!?。！？…\n]+/).map(letters).filter(Boolean)
      if (said === null || sentences.some((sentence) => said.includes(sentence))) speakers.add(name)
    }
  }
  return [...speakers]
}

// The characters who speak in a scene or stand in its set, and its place. A name in the script may carry a note in
// brackets, such as (V.O.).
export function seenIn(library: Library, sceneId: string, inSet: string[]): string[] {
  const spoken = library.script.sections.filter((s) => s.sceneId === sceneId).flatMap((s) => s.blocks.flatMap((b) => (b.type === 'character' ? [nameIn(b.text)] : [])))
  const place = library.scenes.find((s) => s.id === sceneId)?.set?.name
  return [...new Set([...[...spoken, ...inSet].filter((name) => isCharacter(library, name)), ...(place ? [place] : [])])]
}

// A file the crew made: the files of the project it was generated from, unknown for one made before they were noted.
export interface Made {
  file: string
  from?: string[]
  // The gateway's name for the sample this clip is, which its full size is made from.
  sample?: string
}

// The first and last frames given for a clip that a model made.
export function generatedFrames(made: Made[], input: Record<string, unknown>): string[] {
  const generated = new Set(made.flatMap((m) => (/^generated\/.*\.(png|jpe?g|webp)$/i.test(m.file) ? [m.file] : [])))
  return ['image', 'end_image'].flatMap((name) => {
    const frame = typeof input[name] === 'string' ? input[name].replace(/^\.?\//, '') : ''
    return generated.has(frame) ? [frame] : []
  })
}

// The first and last frames of a clip that were generated by themselves. Two pictures show one and the same place only
// when one call made both or one was made from the other; the sheets of people and places, which every picture is made
// from, do not count. The first frame made of an agreed place has no other to go by and passes. A picture the user
// gave, or one drawn by code, is no concern of this.
// ponytail: any one relation is enough, so a frame and its retouched copy pass; hold it against the other shots' frames
// when crews get around it.
export function loneFrames(library: Pick<Library, 'assets' | 'scenes'>, made: Made[], input: Record<string, unknown>): string[] {
  const sheets = new Map(library.assets.flatMap((a) => (a.url && subjectOf(a) ? [[fileOf(a.url), subjectOf(a)!] as const] : [])))
  const from = new Map(made.filter((m) => /^generated\/.*\.(png|jpe?g|webp)$/i.test(m.file) && !sheets.has(m.file)).map((m) => [m.file, m.from ?? []]))
  // A picture and all those it goes back to.
  const line = (file: string, known = new Set<string>()): Set<string> => {
    if (known.has(file) || !from.has(file)) return known
    known.add(file)
    for (const x of from.get(file)!) line(x, known)
    return known
  }
  // One call's files are named alike up to their number.
  const calls = (file: string): string[] => [...line(file)].map((x) => x.replace(/-\d+\.\w+$/, ''))
  const places = (file: string): string[] => [...line(file)].flatMap((x) => from.get(x)!).filter((x) => sheets.has(x) && isPlace(library, sheets.get(x)!))
  return generatedFrames(made, input).filter((frame) => {
    if (!from.has(frame)) return false
    const others = [...from.keys()].filter((x) => x !== frame)
    const related = (of: (file: string) => string[]): boolean => others.some((x) => of(x).some((y) => of(frame).includes(y)))
    return !related(calls) && (places(frame).length === 0 || related(places))
  })
}

// Why a video of these people and places cannot be made yet; null when every one has a picture the user agreed to and
// the input carries it. A clip that starts from a picture or goes on from a clip (`image`, `video`) shows them already.
export function pictureProblem(library: Library, seen: string[], input: Record<string, unknown>): string | null {
  const without = seen.filter((name) => agreedPictures(library, name).length === 0)
  const waiting = without.filter((name) => picturesOf(library, name).length > 0)
  const none = without.filter((name) => !waiting.includes(name))
  if (without.length > 0)
    return [
      'No video yet: clips made apart show the same people and places only when each is made from the same pictures, and the user agrees to those first.',
      ...(none.length > 0 ? [`There is no picture of: ${none.join(', ')}. Make them as the reference-pictures skill says, one generate call each with \`shows\`.`] : []),
      ...(waiting.length > 0 ? [`The user has not agreed yet to the picture of: ${waiting.map((name) => `${name} (${picturesOf(library, name).map((a) => fileOf(a.url!)).join(', ')})`).join('; ')}. When the director gave you this work, hand it back now with these paths, for the director to put before the user in the task table; else ask the user now with ask_user, naming each and where it is in the asset library, and when they say yes, call add_to_library with \`agreed\` and generate again. Has the user left such choices to the crew, look at each picture yourself, and when it is right note it as agreed and go on.`] : []),
      'Who is not to be seen in this clip goes into not_seen.',
    ].join('\n')
  if (typeof input['image'] === 'string' || typeof input['video'] === 'string') return null
  const given = Array.isArray(input['images']) ? input['images'].map((x) => String(x).replace(/^\.?\//, '')) : []
  const left = seen.filter((name) => !agreedPictures(library, name).some((file) => given.includes(file)))
  if (left.length === 0) return null
  return `Put the agreed pictures into \`images\` and name each in the prompt; missing: ${left.map((name) => `${name} (${agreedPictures(library, name).join(', ')})`).join('; ')}. A model that takes no \`images\` cannot keep them the same: use one that does. Who is not to be seen in this clip goes into not_seen.`
}

// Why a video in which these characters speak cannot be made yet; null when the input carries the agreed voice of each.
// A clip that goes on from a finished one (`video`) has their voices from it, and a silent one needs none.
export function voiceProblem(library: Library, speakers: string[], input: Record<string, unknown>, takesAudios: boolean): string | null {
  if (typeof input['video'] === 'string' || input['generate_audio'] === false) return null
  const without = speakers.filter((name) => agreedVoices(library, name).length === 0)
  const waiting = without.filter((name) => voicesOf(library, name).length > 0)
  const none = without.filter((name) => !waiting.includes(name))
  if (without.length > 0)
    return [
      'No video with these lines yet: the model speaks them, and a character sounds the same from clip to clip only when each clip is given the same recording of their voice, which the user agrees to first.',
      ...(none.length > 0 ? [`There is no voice of: ${none.join(', ')}. Make it as the voices-and-sound skill says.`] : []),
      ...(waiting.length > 0 ? [`The user has not agreed yet to the voice of: ${waiting.map((name) => `${name} (${voicesOf(library, name).map((a) => fileOf(a.url!)).join(', ')})`).join('; ')}. Put it before them the way a picture is, to be listened to.`] : []),
    ].join('\n')
  const given = Array.isArray(input['audios']) ? input['audios'].map((x) => String(x).replace(/^\.?\//, '')) : []
  const left = speakers.filter((name) => !agreedVoices(library, name).some((file) => given.includes(file)))
  if (left.length === 0) return null
  if (!takesAudios) return `${left.join(', ')} speak${left.length > 1 ? '' : 's'} in this clip, and this model takes no \`audios\`, so it would make up another voice. Make the clip with a model that takes them (list_models says which).`
  return `Put the agreed voices into \`audios\` and say in the prompt whose each is; missing: ${left.map((name) => `${name} (${agreedVoices(library, name).join(', ')})`).join('; ')}.`
}
