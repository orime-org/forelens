import { z } from 'zod'
import { AssetSchema, ScriptSchema, type Asset } from './records.js'

// The pictures that keep people and places the same from clip to clip: which there are, whom they show, and which the
// user has agreed to. Read by the window for the library and by the main process before a video is generated.

// Who or what a picture is of, as the script names them; null for a file nobody has given a name.
export const subjectOf = (a: Pick<Asset, 'name' | 'source' | 'owner' | 'label'>): string | null => a.name ?? (a.source === 'needed' && a.owner === null ? a.label.split(': ')[0]! : null)

// The project file a media address stands for.
export const fileOf = (url: string): string => decodeURIComponent(new URL(url).pathname).replace(/^\/+/, '')

export const fileAddress = (path: string): string => `forelens-file://project/${path.split('/').map(encodeURIComponent).join('/')}`

const KeptSchema = z.object({
  scenes: z.array(z.object({ id: z.string(), title: z.string(), set: z.object({ name: z.string() }).nullable() })),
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

// The characters who speak in a scene or stand in its set, and its place. A name in the script may carry a note in
// brackets, such as (V.O.).
export function seenIn(library: Library, sceneId: string, inSet: string[]): string[] {
  const spoken = library.script.sections.filter((s) => s.sceneId === sceneId).flatMap((s) => s.blocks.flatMap((b) => (b.type === 'character' ? [b.text.replace(/[(（].*$/, '').trim()] : [])))
  const place = library.scenes.find((s) => s.id === sceneId)?.set?.name
  return [...new Set([...[...spoken, ...inSet].filter((name) => isCharacter(library, name)), ...(place ? [place] : [])])]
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
