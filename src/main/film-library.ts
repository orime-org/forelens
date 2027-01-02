import { z } from 'zod'
import { GenerationSchema } from '../shared/workspace/records.js'
import {
  fileOf,
  isCharacter,
  isPlace,
  baseOf,
  cutFrom,
  filesInState,
  readLibrary,
  stateOf,
  voicesInUse,
  speakersIn,
  subjectOf,
  type Library,
  type Made,
} from '../shared/workspace/pictures.js'
import { assetOf, drawnStraight, listed as listedFiles, madeForScene, madeOutOf, replacedIn } from '../shared/workspace/roots.js'
import { SET } from '../shared/workspace/standing.js'
import { madeFiles, madeFrom } from './made-by.js'
import { wrongWith } from './film-review.js'
import { filmHolds } from './whole-film.js'
import { type Plan } from './plan.js'
import { loadChat, loadRecords } from './chat-log.js'
import { placeNotes } from './scene-store.js'

// The asset library in words: under each name its pictures and voice, and which of them the clips are made from.
export function libraryText(library: Library): string {
  const groups = new Map<string, string[]>()
  const others: string[] = []
  for (const a of library.assets) {
    const name = subjectOf(a)
    const file = a.url ? fileOf(a.url) : (a.path ?? null)
    if (name === null) {
      if (file) others.push(`- ${file} (${a.media}, ${a.source === 'user' ? 'given by the user' : 'made here'}): ${a.label}`)
      continue
    }
    const lines = groups.get(name) ?? [
      `${name} (${isPlace(library, name) ? 'place' : isCharacter(library, name) ? 'character' : 'thing'})${a.label === name ? '' : `: ${a.label.replace(`${name}: `, '')}`}`,
    ]
    if (file)
      lines.push(
        `  - ${file}${a.media === 'audio' ? ' (voice)' : ''}: ${a.step === 'ready' ? 'in use' : 'not in use'}${a.media === 'image' && baseOf(library, name) === file ? ', base picture' : ''}${a.state ? `, as "${a.state}"` : ''}`,
      )
    groups.set(name, lines)
  }
  for (const s of library.scenes)
    for (const x of s.states ?? [])
      groups
        .get(x.name)
        ?.push(
          `  - in scene "${s.title}"${x.shots ? `, shots ${x.shots.join(', ')}` : ''}: as "${x.state}"${x.of ? `, drawn from "${x.of}"` : ''}${x.pictured === false ? ', needs no picture of its own' : ''}; changes: ${x.changes}; stays: ${x.stays}`,
        )
  const speakers = speakersIn(
    library,
    library.scenes.map((s) => s.id),
  )
  const has = (name: string, media: 'image' | 'audio'): boolean => library.assets.some((a) => a.url && a.media === media && subjectOf(a) === name)
  const named = [...groups].map(([name, lines]) =>
    [
      ...lines,
      ...(has(name, 'image') ? [] : ['  - no picture yet']),
      ...(speakers.includes(name) && !has(name, 'audio') ? ['  - has lines in the script, no voice yet'] : []),
    ].join('\n'),
  )
  return [
    ...(named.length > 0 ? named : ['The film has no characters, places or things yet.']),
    ...(others.length > 0 ? [`Other files:\n${others.join('\n')}`] : []),
  ].join('\n')
}

// The finished video each scene is seen with in the film, in order; `file` is null for one that has none yet. `old`: also
// one that is out of date.
export function filmFiles(records: unknown, old = false): { id: string; title: string; file: string | null }[] {
  const kept = z
    .object({ scenes: z.array(z.object({ id: z.string(), title: z.string() })), generations: z.array(GenerationSchema).default([]) })
    .safeParse(records)
  if (!kept.success) return []
  return kept.data.scenes.map(({ id, title }) => {
    const delivered = kept.data.generations.filter(
      (g) =>
        g.target.kind === 'scene' && g.target.sceneId === id && g.mode === 'delivery' && (g.status === 'ready' || (old && g.status === 'stale')) && g.videoUrl,
    )
    const newest = delivered.reduce<(typeof delivered)[number] | null>((a, g) => (a && a.version > g.version ? a : g), null)
    return { id, title, file: newest && fileOf(newest.videoUrl!) }
  })
}

// Where the film meets a clip that begins or ends its scene: the end of the scene before and the start of the one after,
// as far as they have a video. `frames`: how long the clip's own scene is.
export function scenesBeside(
  film: ReturnType<typeof filmFiles>,
  stretch: { scene: string; from: number; to: number },
  frames: number,
): { file: string; side: 'before' | 'after'; at: number; of: string }[] {
  const here = film.findIndex((s) => s.id === stretch.scene)
  if (here < 0) return []
  const [before, after] = [film[here - 1], film[here + 1]]
  return [
    ...(stretch.from === 0 && before?.file ? [{ file: before.file, side: 'before' as const, at: Infinity, of: before.title }] : []),
    ...(stretch.to >= frames && after?.file ? [{ file: after.file, side: 'after' as const, at: 0, of: after.title }] : []),
  ]
}

// Why these files cannot be used: something they were made from is not in use any more. Null when none is out of date.
export function outOfDate(root: string, files: string[], itself = false): string | null {
  const library = readLibrary(loadRecords(root))
  const made = madeFiles(root)
  const old = [...new Set(files.map((f) => f.replace(/^\.?\//, '')))].flatMap((f) => {
    const from = replacedIn(library, made, f, itself)
    return from.length > 0
      ? [
          `- ${f}: ${from.map((x) => `${x.file === f ? 'it' : x.file} is a picture or voice of ${x.name}${x.state ? ` as "${x.state}"` : ''} that is not in use; in use: ${(assetOf(library, x.file)?.media === 'audio' ? voicesInUse(library, x.name) : filesInState(library, x.name, x.state ?? null)).join(', ') || baseOf(library, x.name) || 'none'}`).join('; ')}`,
        ]
      : []
  })
  return old.length > 0
    ? `Out of date:\n${old.join('\n')}\nBeside what is made from the pictures in use now, it would show another person, place or thing. Make it again from those, beginning with the first step (\`trace\` lists them), or, when the user has said that it is good as it is, put that down with accept_result.`
    : null
}

// Pictures nobody can tell the origin of: neither given by the user, nor made with a tool here, nor said where they were
// cut from.
// The pictures the user chose on the cards they answered, which show what they want.
export const pickedByUser = (root: string): string[] =>
  loadChat(root).flatMap(({ ask }) =>
    (ask?.answers ?? []).flatMap((a) =>
      (ask!.card.questions[a.index]?.options ?? []).flatMap((o) => (o.picture && a.selected.includes(o.label) ? [o.picture] : [])),
    ),
  )

export const ofUnknownOrigin = (root: string, files: string[]): string[] => {
  const picked = pickedByUser(root)
  const known = new Map(madeFiles(root).map((m) => [m.file, m.from]))
  const { assets } = readLibrary(loadRecords(root))
  return files
    .map((f) => f.replace(/^\.?\//, ''))
    .filter(
      (f) =>
        !/^[a-z]+:/i.test(f) &&
        !/^(assets|generated)\//.test(f) &&
        !picked.includes(f) &&
        known.get(f) === undefined &&
        !assets.some((a) => a.base && a.url && fileOf(a.url) === f),
    )
}

// Where a file that something was found wrong with comes from, and what else was made from the same: a fault is mended at
// the step it came in at, and everything that rests on that step with it. Empty when nothing was found.
export function affectedBy(root: string, files: string[]): string {
  const wrong = files.filter((f) => wrongWith(root, f, true))
  if (wrong.length === 0) return ''
  const library = readLibrary(loadRecords(root))
  const made = madeFiles(root)
  const from = [...new Set(wrong.flatMap((f) => madeFrom(root, f)))]
  if (from.length === 0) return ''
  const rest = madeOutOf(
    made,
    from.filter((f) => assetOf(library, f)),
  ).filter((f) => !files.includes(f))
  return [
    'What you do not agree with, answer with answer_review before you make anything again. The rest you mend.',
    'It was made from the following. Find the step the fault came in at and mend it there, not further down:',
    ...listedFiles(library, from),
    ...(rest.length > 0
      ? ['When one of the pictures or voices is what is wrong, this was made from them too and is made again with it:', ...listedFiles(library, rest)]
      : []),
  ].join('\n')
}

// What was made from words of the plan that are different now, scene by scene; empty when nothing was.
export function restingOn(root: string, before: Plan, now: Plan): string {
  const library = readLibrary(loadRecords(root))
  const made = madeFiles(root)
  const film = before.style !== now.style
  const parts = library.scenes.flatMap((s) => {
    const [was, is] = [before, now].map((p) => p.scenes.find((x) => x.title === s.title))
    if (!was || !is || (!film && JSON.stringify(was) === JSON.stringify(is))) return []
    const files = listedFiles(library, madeForScene(library, made, s.id))
    return files.length > 0 ? [`Scene "${s.title}":\n${files.join('\n')}`] : []
  })
  return parts.length > 0
    ? `${film ? 'The style of the film' : 'What these scenes are made from'} is different now. Made from the words before, in the order it was made; go through it from the first step on, have what no longer fits made again with everything after it, and leave the rest:\n${parts.join('\n')}`
    : ''
}

// What is lost when this picture goes out of use, in words: it is the only one of somebody or something as they are there;
// null for any other file.
export function leftWithout(library: Library, made: Made[], file: string): string | null {
  const a = assetOf(library, file)
  const name = a && a.media === 'image' ? subjectOf(a) : null
  if (!a || !name) return null
  const used = filesInState(library, name, a.state ?? null)
  if (used.length !== 1 || used[0] !== file) return null
  const from = listedFiles(library, madeOutOf(made, [file]))
  return `No picture of ${name}${a.state ? ` as "${a.state}"` : ''} is in use any more: no clip that shows it so can be made${from.length > 0 ? `, and what was made from this one is out of date:\n${from.join('\n')}\n` : '. '}Put it back in use, unless another one takes its place now.`
}

// The side a picture shows its place from: the still of the empty set it was drawn over, or that of the picture of the
// same place and state it was mended from; null for one drawn from the base picture alone.
function sideOf(library: Library, made: Made[], name: string, state: string, file: string, seen: string[] = []): string | null {
  const from = made.findLast((m) => m.file === file)?.from ?? []
  const before = from.filter((f) => {
    const a = assetOf(library, f)
    return a && a.state === state && subjectOf(a) === name && ![...seen, file].includes(f)
  })
  return from.find((f) => SET.test(f)) ?? before.map((f) => sideOf(library, made, name, state, f, [...seen, file])).find(Boolean) ?? null
}

// Where a file goes in the library, and which files of the same person, place or thing go out of use for it; or why it
// cannot go there. A picture is the base, or was drawn from it.
export function placeInLibrary(
  library: Library,
  made: Made[],
  file: string,
  {
    shows,
    in_use,
    state,
    base,
    because,
  }: { shows?: string | undefined; in_use?: boolean | undefined; state?: string | undefined; base?: true | undefined; because?: string | undefined },
): string | { name: string | null; out: string[]; base?: true; state?: string } {
  const there = assetOf(library, file)
  const name = shows === undefined ? ((there && subjectOf(there)) ?? null) : shows || null
  const as = state ?? there?.state
  const kept = { name, out: [], ...(as === undefined ? {} : { state: as }) }
  if (!name) return base || state ? 'Say in `shows` whom or what it is of.' : { name, out: [] }
  if (state !== undefined && !stateOf(library, name, state))
    return `The plan knows no state "${state}" of ${name}. The director writes it into "states" of the scenes, with what changes and what stays; pass it on.`
  const old = baseOf(library, name)
  if (in_use === undefined) return base ? 'A base picture is in use: say `in_use` too.' : kept
  const sound = /\.(mp3|wav|m4a)$/i.test(file)
  const others = library.assets.filter((a) => a.url && a !== there && a.step === 'ready' && subjectOf(a) === name && a.media === (sound ? 'audio' : 'image'))
  const inState = others.filter((a) => a.state === as).map((a) => fileOf(a.url!))
  const resting = as === undefined ? [] : others.filter((a) => a.state && stateOf(library, name, a.state)?.of === as).map((a) => fileOf(a.url!))
  if (sound) return { ...kept, out: in_use ? inState : [] }
  if (!in_use)
    return file === old && others.length > 0
      ? `${file} is the base picture of ${name}, and the others in use were drawn from it. Put the one that takes its place in use instead, with \`base\` and \`because\`.`
      : { ...kept, out: resting }
  if (file === old)
    return {
      ...kept,
      base: true,
      out: base ? others.filter((a) => !a.state && !madeOutOf(made, [file]).includes(fileOf(a.url!))).map((a) => fileOf(a.url!)) : [],
    }
  const all = others.map((a) => fileOf(a.url!))
  if (base && as !== undefined) return 'A state is never the base picture.'
  if (base && all.length > 0 && !because)
    return `${old ? `${old} is the base picture of ${name}` : `${all.join(', ')} are in use`}. Say in \`because\` why this one takes its place: everything made from what goes out of use is made again with it.`
  if (base || all.length === 0)
    return as === undefined ? { ...kept, base: true, out: all } : `${name} has no base picture in use yet, and "${as}" is drawn from it. Make that first.`
  if (!old) return `Several pictures of ${name} are in use and none is the base: ${all.join(', ')}. Name one first, with \`base\` and \`because\`.`
  const from = made.findLast((m) => m.file === file)?.from ?? []
  const of = as === undefined ? undefined : stateOf(library, name, as)?.of
  const sources = of ? filesInState(library, name, of) : [old]
  const source = sources.find((s) => from.some((f) => cutFrom(made, f, s))) ?? sources[0]
  if (!source || !from.some((f) => cutFrom(made, f, source) || drawnStraight(library, made, name, source, f)))
    return `This picture was not drawn from ${source ?? `${name} as "${of}"`}, so it shows another ${name} in small things nobody asked for. ${madeOutOf(made, [source ?? old]).includes(file) ? 'It is a copy of a copy. ' : ''}Make it again with generate, with ${source ?? old} in \`images\` and what changes in the words. When you cut it out of that file yourself, say so in \`cut_from\`; when it is to be the base picture from now on, say \`base\` and \`because\`.`
  if (as === undefined) return { ...kept, out: [] }
  if (!isPlace(library, name)) return { ...kept, out: [...inState, ...resting] }
  const side = sideOf(library, made, name, as, file)
  const replaced = inState.filter((f) => sideOf(library, made, name, as, f) === side)
  const after = madeOutOf(made, replaced)
  return { ...kept, out: [...inState.filter((f) => replaced.includes(f) || after.includes(f)), ...(replaced.length > 0 ? resting : [])] }
}

// Why the film cannot be called finished yet; null as long as scenes are still to be made, and once it was judged whole.
export function filmNotJudged(root: string): string | null {
  const files = filmFiles(loadRecords(root)).flatMap((s) => s.file ?? [])
  if (files.length === 0 || files.length < filmFiles(loadRecords(root)).length || filmHolds(root, files)) return null
  return 'Every scene has its video, and nobody has judged the film as a whole yet, or what they found is not mended. Call review_film, have what it finds mended, and then mark the last rows done.'
}

// What is said of the place of a scene that other scenes share.
export function sharedPlace(root: string, scene: string): string {
  const said = placeNotes(
    root,
    scene,
    readLibrary(loadRecords(root)).scenes.map(({ id, title, set }) => ({ id, title, place: set?.name ?? null })),
  )
  return said && `${said}\n`
}
