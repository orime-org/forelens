import { z } from 'zod'
import type { Joined } from '../edit-plan.js'
import { plannedShots } from './acting.js'
import { ActingSchema, AssetSchema, ScriptSchema, StateSchema, type Asset, type State } from './records.js'

// The pictures and voices that keep people and places the same from clip to clip: which there are, whose they are, and
// which are in use. Read by the window for the library and by the main process before a video is generated.

// Who or what a picture is of, as the script names them; null for a file nobody has given a name.
export const subjectOf = (a: Pick<Asset, 'name' | 'source' | 'owner' | 'label'>): string | null =>
  a.name ?? (a.source === 'needed' && a.owner === null ? a.label.split(': ')[0]! : null)

// The project file a media address stands for.
export const fileOf = (url: string): string => decodeURIComponent(new URL(url).pathname).replace(/^\/+/, '')

export const fileAddress = (path: string): string => `forelens-file://project/${path.split('/').map(encodeURIComponent).join('/')}`

const KeptSchema = z.object({
  scenes: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      summary: z.string().optional(),
      set: z.object({ name: z.string() }).nullable(),
      acting: z.array(ActingSchema).optional().catch(undefined),
      states: z.array(StateSchema).optional().catch(undefined),
      // Set by `onlyShots`: the shots of it that are asked about, counted from 1; left out for all.
      only: z.array(z.number()).optional(),
    }),
  ),
  script: ScriptSchema,
  assets: z.array(AssetSchema),
  agents: z.array(z.object({ id: z.string().optional(), template: z.string().optional(), boundEntityId: z.string().optional() })),
})
export type Library = z.infer<typeof KeptSchema>
export const readLibrary = (records: unknown): Library => {
  const kept = KeptSchema.safeParse(records)
  return kept.success ? kept.data : { scenes: [], script: { sections: [] }, assets: [], agents: [] }
}

// The library as a clip of some shots of a scene sees it: what is so in the others is nothing to that clip.
export const onlyShots = (library: Library, sceneId: string, shots: number[]): Library => ({
  ...library,
  scenes: library.scenes.map((s) => (s.id === sceneId ? { ...s, only: shots } : s)),
})
const statesHere = (s: Library['scenes'][number] | undefined): State[] =>
  s?.states?.filter((x) => !s.only || !x.shots || x.shots.some((n) => s.only!.includes(n))) ?? []

export const isPlace = (library: Pick<Library, 'scenes' | 'assets'>, name: string): boolean =>
  library.scenes.some((s) => s.set?.name === name) || library.assets.some((a) => a.kind === 'location' && subjectOf(a) === name)
export const isCharacter = (library: Pick<Library, 'agents'>, name: string): boolean => library.agents.some((a) => a.boundEntityId === name)

export const picturesOf = (library: Library, name: string): Asset[] => library.assets.filter((a) => subjectOf(a) === name && a.url && a.media === 'image')
export const picturesInUse = (library: Library, name: string): string[] =>
  picturesOf(library, name).flatMap((a) => (a.step === 'ready' ? [fileOf(a.url!)] : []))

const voicesOf = (library: Library, name: string): Asset[] => library.assets.filter((a) => subjectOf(a) === name && a.url && a.media === 'audio')
export const voicesInUse = (library: Library, name: string): string[] => voicesOf(library, name).flatMap((a) => (a.step === 'ready' ? [fileOf(a.url!)] : []))

// How somebody or something looks in these scenes, by the plan: null for as on their base picture. Both, when it changes
// within a scene.
export function statesIn(library: Pick<Library, 'scenes'>, name: string, sceneIds: string[]): (string | null)[] {
  const found = new Set<string | null>()
  for (const id of sceneIds.length > 0 ? sceneIds : ['']) {
    const scene = library.scenes.find((s) => s.id === id)
    const here = statesHere(scene).filter((x) => x.name === name)
    const shots = scene?.only ?? plannedShots(scene?.summary ?? '').shots.map((_, i) => i + 1)
    for (const x of here) found.add(x.state)
    // A state named for every shot leaves none for the base picture.
    if (here.every((x) => x.shots) && (shots.length === 0 || shots.some((n) => !here.some((x) => x.shots!.includes(n))))) found.add(null)
  }
  return [...found]
}
export const stateOf = (library: Pick<Library, 'scenes'>, name: string, state: string): State | undefined =>
  library.scenes.flatMap((s) => s.states ?? []).find((x) => x.name === name && x.state === state)

// The one picture everything else of somebody or something is drawn from. In a project from before there were base
// pictures it is the only one in use; null when several are and none was named.
export function baseOf(library: Library, name: string): string | null {
  const used = picturesOf(library, name).filter((a) => a.step === 'ready' && a.state === undefined)
  const base = used.find((a) => a.base) ?? (used.length === 1 ? used[0] : undefined)
  return base ? fileOf(base.url!) : null
}
// The base pictures of the place of a scene and of these people and things in it, as "name: file".
export const basesIn = (library: Library, sceneId: string, names: string[]): string[] =>
  [...new Set([library.scenes.find((s) => s.id === sceneId)?.set?.name ?? '', ...names])].flatMap((name) => {
    const base = name && baseOf(library, name)
    return base ? [`${name}: ${base}`] : []
  })
// The files that show or sound like them in this state: what a clip has to be given one of.
export function filesInState(library: Library, name: string, state: string | null, media: 'image' | 'audio' = 'image'): string[] {
  const used = (media === 'image' ? picturesOf : voicesOf)(library, name).filter((a) => a.step === 'ready')
  const of = used.filter((a) => a.state === (state ?? undefined)).map((a) => fileOf(a.url!))
  if (media === 'audio') return of.length > 0 || state === null ? of : filesInState(library, name, null, 'audio')
  const base = baseOf(library, name)
  if (state === null) return base ? [base] : []
  const planned = stateOf(library, name, state)
  // Its look is that of the picture it comes from.
  return of.length === 0 && planned?.pictured === false && planned.of !== state ? filesInState(library, name, planned.of ?? null) : of
}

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
      const sentences = block.text
        .replace(/^\s*[(（][^)）]*[)）]/, '')
        .split(/[.!?。！？…\n]+/)
        .map(letters)
        .filter(Boolean)
      if (said === null || sentences.some((sentence) => said.includes(sentence))) speakers.add(name)
    }
  }
  return [...speakers]
}

// The characters who speak in a scene or stand in its set, and its place. A name in the script may carry a note in
// brackets, such as (V.O.).
export function seenIn(library: Library, sceneId: string, inSet: string[]): string[] {
  const spoken = library.script.sections
    .filter((s) => s.sceneId === sceneId)
    .flatMap((s) => s.blocks.flatMap((b) => (b.type === 'character' ? [nameIn(b.text)] : [])))
  const place = library.scenes.find((s) => s.id === sceneId)?.set?.name
  return [...new Set([...[...spoken, ...inSet].filter((name) => isCharacter(library, name)), ...(place ? [place] : [])])]
}

// The things of the film seen in these scenes: those that stand in the set, that the plan or the prompt names, or that
// look otherwise there. One that nobody has a picture of counts when another scene shows it too, or shows it otherwise.
// ponytail: a thing called something else in every text goes unseen; have the plan list the things of a scene when crews do that.
export function thingsIn(library: Library, sceneIds: string[], inSet: string[], prompt = ''): string[] {
  const names = [...new Set(library.assets.flatMap((a) => (a.media === 'image' ? (subjectOf(a) ?? []) : [])))].filter(
    (name) => !isPlace(library, name) && !isCharacter(library, name),
  )
  const has = (text: string, name: string): boolean => text.toLowerCase().includes(name.toLowerCase())
  const told = ({ summary = '', only }: Library['scenes'][number]): string =>
    only
      ? plannedShots(summary)
          .shots.filter((_, i) => only.includes(i + 1))
          .join('\n')
      : summary
  const named = (id: string, name: string): boolean =>
    library.scenes.some((s) => s.id === id && (has(told(s), name) || statesHere(s).some((x) => x.name === name)))
  return names.filter((name) => {
    if (!inSet.includes(name) && !has(prompt, name) && !sceneIds.some((id) => named(id, name))) return false
    return (
      picturesOf(library, name).length > 0 ||
      library.scenes.filter((s) => named(s.id, name)).length > 1 ||
      statesIn(library, name, sceneIds).some((state) => state !== null)
    )
  })
}

// Where the furniture of a set stands: across the floor in metres and the way it faces in degrees, by the thing's id.
export type Stands = Record<string, { name: string; at: [number, number, number] }>

// A file the crew made: the files of the project it was generated from, unknown for one made before they were noted.
export interface Made {
  file: string
  from?: string[]
  // The gateway's name for the sample this clip is, which its full size is made from.
  sample?: string
  // The user takes it as it is, also when something it was made from has changed since.
  asIs?: true
  // For a still of a set: where its furniture stood.
  stands?: Stands
  // For a finished video: the clips and sounds place_real_video put it together from.
  joined?: Joined
  // An agent drew it by code or cut it out itself, so nobody has looked at it as it came.
  own?: true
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
// from, do not count. The first frame made of a place has no other to go by and passes. A picture the user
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

// Whether a file is that picture or a part cut out of it, however many cuts lie between: a cut leaves what it shows as it is.
export function cutFrom(made: Made[], file: string, source: string): boolean {
  for (const known = new Set<string>(); file.normalize() !== source.normalize(); file = made.findLast((m) => m.file === file)!.from![0]!) {
    if (known.has(file) || /^(generated|renders\/compared)\//.test(file) || made.findLast((m) => m.file === file)?.from?.length !== 1) return false
    known.add(file)
  }
  return true
}

// The input with every part that was cut out of a picture standing for that picture. A part is that very picture, without
// what does not belong in this clip, so it shows nothing another way, also when the library has it under the same name. One
// drawn anew from it is another picture, and the base picture or that of a state, cut out or not, stands for itself. The frame a clip goes on from is out of a video and stands for
// nothing in the library, so it is left out.
export function wholePictures(library: Library, made: Made[], input: Record<string, unknown>): Record<string, unknown> {
  const from = new Map(made.map((m) => [m.file, m.from ?? []]))
  const named = new Map(library.assets.flatMap((a) => (a.url && subjectOf(a) ? [[fileOf(a.url), a] as const] : [])))
  // The base picture that a part of it, in the library under the same name, was cut from.
  const baseBehind = (file: string): string | null => {
    const part = named.get(file)
    const base = part && part.step === 'ready' && part.state === undefined ? baseOf(library, subjectOf(part)!) : null
    return base && cutFrom(made, file, base) ? base : null
  }
  const whole = (x: unknown): unknown => {
    let file = typeof x === 'string' ? x.replace(/^\.?\//, '') : ''
    file = baseBehind(file) ?? file
    for (const known = new Set<string>(); !known.has(file) && !named.has(file) && !/^(generated|renders\/compared)\//.test(file);) {
      known.add(file)
      const [source, ...more] = from.get(file) ?? []
      if (source && more.length === 0 && /\.(png|jpe?g|webp)$/i.test(source)) file = source
      else if (source && /\.(mp4|webm|mov)$/i.test(source)) return null
    }
    return file || x
  }
  return {
    ...input,
    ...(input['image'] === undefined ? {} : { image: whole(input['image']) ?? input['image'] }),
    ...(Array.isArray(input['images']) ? { images: input['images'].map(whole).filter((x) => x !== null) } : {}),
  }
}

interface Wanted {
  name: string
  state: string | null
  called: string
  files: string[]
}
const wantedIn = (library: Library, seen: string[], sceneIds: string[], asNow: string[]): Wanted[] =>
  seen.flatMap((name) =>
    statesIn(library, name, sceneIds).map((state) => ({
      name,
      state,
      called: state === null ? name : `${name} as "${state}"`,
      files: [
        ...filesInState(library, name, state),
        ...picturesOf(library, name).flatMap((a) => (a.state === (state ?? undefined) && asNow.includes(fileOf(a.url!)) ? [fileOf(a.url!)] : [])),
      ],
    })),
  )

// Why a clip has too many pictures: a second one of the same thing, or a part cut out of one, says something else than
// the first somewhere, and the model takes now one and now the other. A place may be seen from two sides.
export function pictureTooMany(library: Library, seen: string[], input: Record<string, unknown>, sceneIds: string[] = [], asNow: string[] = []): string | null {
  const wanted = wantedIn(library, seen, sceneIds, asNow)
  const right = new Set(wanted.flatMap((w) => w.files))
  const shown = new Map(library.assets.flatMap((a) => (a.url && subjectOf(a) ? [[fileOf(a.url), subjectOf(a)!] as const] : [])))
  const extra = [...new Set(givenImages(input))].filter((file) => {
    const name = shown.get(file)
    return !right.has(file) && (name === undefined ? file.startsWith('renders/') : !isPlace(library, name) && wanted.some((w) => w.name === name))
  })
  if (extra.length === 0) return null
  const of = (file: string): string => {
    const name = shown.get(file)
    return name === undefined
      ? 'a part or a still of nobody by name'
      : `${name}, which ${wanted.flatMap((w) => (w.name === name ? w.files : [])).join(' or ')} shows`
  }
  return `Each person, place and thing goes into a clip with one picture. Take out: ${extra.map((file) => `${file} (${of(file)})`).join('; ')}. Two pictures of one thing differ somewhere, and the model takes now one and now the other; where everything is comes from the white model, and a detail is said in words. When one of these shows it better, put that one in use as its picture with add_to_library.`
}

// Why a picture or video of these people, places and things cannot be made yet; null when each has the picture it is seen
// by in these scenes, its base picture or that of its state there, or a view of a place as its set is now (`asNow`), and
// the input carries it. A clip that starts from a
// picture or goes on from a clip (`image`, `video`) shows them already.
export function pictureProblem(library: Library, seen: string[], input: Record<string, unknown>, sceneIds: string[] = [], asNow: string[] = []): string | null {
  const wanted = wantedIn(library, seen, sceneIds, asNow)
  const without = wanted.filter((w) => w.files.length === 0)
  const inState = (w: Wanted): string[] =>
    picturesOf(library, w.name)
      .filter((a) => a.state === (w.state ?? undefined))
      .map((a) => fileOf(a.url!))
  const several = without.filter((w) => w.state === null && picturesInUse(library, w.name).length > 1)
  const waiting = without.filter((w) => !several.includes(w) && inState(w).length > 0)
  const none = without.filter((w) => !several.includes(w) && !waiting.includes(w))
  if (without.length > 0)
    return [
      'Not yet: what is made apart shows the same people, places and things only when each is made from the same pictures, so those come first.',
      ...(none.length > 0
        ? [
            `There is no picture of: ${none.map((w) => w.called).join(', ')}. Make them as the reference-pictures skill says, one generate call each with \`shows\`, and \`state\` for one that is not as on the base picture.`,
          ]
        : []),
      ...(waiting.length > 0
        ? [
            `No picture is in use yet of: ${waiting.map((w) => `${w.called} (${inState(w).join(', ')})`).join('; ')}. Open each and hold it against the script, the style and the base picture: when it is right, say so with add_to_library (\`in_use\`) and go on; when it is not, make it again. The user sees them all in the asset library and pins a note on what they want different.`,
          ]
        : []),
      ...(several.length > 0
        ? [
            `Several pictures are in use and none is the base picture of: ${several.map((w) => `${w.name} (${picturesInUse(library, w.name).join(', ')})`).join('; ')}. Pictures that know nothing of each other show another person or place each. Pick the one that shows the whole of them best and name it with add_to_library (\`in_use\`, \`base\`, \`because\`); the others go out of use, and what is still needed of them is drawn from it.`,
          ]
        : []),
      'Who is not to be seen goes into not_seen.',
    ].join('\n')
  if (typeof input['image'] === 'string' || typeof input['video'] === 'string') return null
  const given = givenImages(input)
  const other = wanted.flatMap((w) =>
    picturesOf(library, w.name)
      .filter((a) => a.state !== undefined && given.includes(fileOf(a.url!)) && !wanted.some((x) => x.name === w.name && x.state === a.state))
      .map((a) => `${fileOf(a.url!)} shows ${w.name} as "${a.state}"`),
  )
  if (other.length > 0)
    return `The plan has them otherwise in these scenes: ${[...new Set(other)].join('; ')}. Take it out, or have the director put that state into the plan.`
  const left = wanted.filter((w) => !w.files.some((file) => given.includes(file)))
  if (left.length === 0) return null
  // A state without a picture of its own looks as what it comes from, the base picture when nothing is said.
  const like = left.flatMap((w) => {
    if (w.state !== null && stateOf(library, w.name, w.state)?.pictured !== false) return []
    const shown = wanted.find((x) => x.name === w.name && x.state !== null && x.files.some((file) => given.includes(file)))
    if (shown && w.state === null)
      return [
        ` ${w.name} is wanted as on its base picture too, because some shots here are in "shots" of none of its states. When it looks as in "${shown.state}" there as well, have the director add those shots to that state.`,
      ]
    return shown
      ? [
          ` "${w.state}" of ${w.name} has no picture of its own. When it looks as in "${shown.state}", have the director write "of": "${shown.state}" into that state; its picture is then enough.`,
        ]
      : []
  })
  return `Put the pictures in use into \`images\` and name each in the prompt; missing: ${left.map((w) => `${w.called} (${w.files.join(', ')})`).join('; ')}. A view drawn from a picture does not take its place. A part cut out of it does, when the rest of it does not belong in this clip: say with add_to_library (\`cut_from\`) what it was cut from. A model that takes no \`images\` cannot keep them the same: use one that does. Who is not to be seen in this clip goes into not_seen.${like.join('')}`
}
export const givenImages = (input: Record<string, unknown>): string[] =>
  [input['image'], ...(Array.isArray(input['images']) ? input['images'] : [])]
    .filter((x): x is string => typeof x === 'string')
    .map((x) => x.replace(/^\.?\//, ''))

// A recording that gives a character's voice says words of its own, and the model has spoken them in place of the line.
// So that nobody has to think of it, the prompt is told each time that they are not to be heard.
export function onlyTimbre(library: Library, input: Record<string, unknown>): Record<string, unknown> {
  const prompt = input['prompt']
  if (typeof prompt !== 'string' || !Array.isArray(input['audios'])) return input
  const voices = library.assets.filter((a) => a.media === 'audio' && a.url && isCharacter(library, subjectOf(a) ?? '')).map((a) => fileOf(a.url!))
  const marks = input['audios'].flatMap((file, i) => (voices.includes(String(file).replace(/^\.?\//, '')) ? [`{{ref:audios:${i + 1}}}`] : []))
  if (marks.length === 0) return input
  const told = /\p{Script=Han}/u.test(prompt)
    ? `${marks.join('、')} 只取音色，录音里说的话一句也不要；片中只说上面写的台词。`
    : `Take only the timbre from ${marks.join(', ')}: none of the words spoken in a recording is heard, only the lines written above.`
  return prompt.includes(told) ? input : { ...input, prompt: `${prompt}\n${told}` }
}

// Why a video in which these characters speak cannot be made yet; null when the input carries the voice in use of each.
// A clip that goes on from a finished one (`video`) has their voices from it, and a silent one needs none.
export function voiceProblem(
  library: Library,
  speakers: string[],
  input: Record<string, unknown>,
  takesAudios: boolean,
  sceneIds: string[] = [],
): string | null {
  const voices = (name: string): string[][] => statesIn(library, name, sceneIds).map((state) => filesInState(library, name, state, 'audio'))
  if (typeof input['video'] === 'string' || input['generate_audio'] === false) return null
  const without = speakers.filter((name) => voices(name).some((files) => files.length === 0))
  const waiting = without.filter((name) => voicesOf(library, name).length > 0)
  const none = without.filter((name) => !waiting.includes(name))
  if (without.length > 0)
    return [
      'No video with these lines yet: the model speaks them, and a character sounds the same from clip to clip only when each clip is given the same recording of their voice.',
      ...(none.length > 0 ? [`There is no voice of: ${none.join(', ')}. Make it as the voices-and-sound skill says.`] : []),
      ...(waiting.length > 0
        ? [
            `No voice is in use yet of: ${waiting
              .map(
                (name) =>
                  `${name} (${voicesOf(library, name)
                    .map((a) => fileOf(a.url!))
                    .join(', ')})`,
              )
              .join(
                '; ',
              )}. Say with add_to_library (\`in_use\`) which one it is; the user hears it in the asset library and in the clips, and pins a note when it is not right.`,
          ]
        : []),
    ].join('\n')
  const given = Array.isArray(input['audios']) ? input['audios'].map((x) => String(x).replace(/^\.?\//, '')) : []
  const left = speakers.filter((name) => voices(name).some((files) => !files.some((file) => given.includes(file))))
  if (left.length === 0) return null
  if (!takesAudios)
    return `${left.join(', ')} speak${left.length > 1 ? '' : 's'} in this clip, and this model takes no \`audios\`, so it would make up another voice. Make the clip with a model that takes them (list_models says which).`
  return `Put the voices in use into \`audios\` and say in the prompt whose each is; missing: ${left.map((name) => `${name} (${voices(name).flat().join(', ')})`).join('; ')}.`
}
