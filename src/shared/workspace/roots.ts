import { baseOf, cutFrom, fileOf, filesInState, givenImages, picturesInUse, picturesOf, stateOf, subjectOf, type Library, type Made } from './pictures.js'
import type { Asset } from './records.js'
import { madeOfStretch } from './white-model.js'

// Where every picture, voice and clip of the film comes from, and what comes of it. Each character, place and thing has
// one base picture; whatever else shows them is drawn from it, so nothing drifts away step by step; and when one of them
// is exchanged, all that was made from it is known and made again.

const same = (a: string, b: string): boolean => a.normalize() === b.normalize()
const recordOf = (made: Made[], file: string): Made | undefined => made.findLast((m) => same(m.file, file))
export const assetOf = (library: Pick<Library, 'assets'>, file: string): Asset | undefined =>
  library.assets.find((a) => a.url?.startsWith('forelens-file:') && same(fileOf(a.url), file))
const inUse = (library: Library, a: Asset): boolean =>
  library.assets.some((x) => x.step === 'ready' && x.url && x.media === a.media && x.state === a.state && subjectOf(x) === subjectOf(a))

// What a file shows and what it is there, in words; null for one that shows nobody by name.
export function roleOf(library: Library, file: string): string | null {
  const a = assetOf(library, file)
  const name = a && subjectOf(a)
  if (!a || !name) return null
  if (a.media === 'audio') return `the voice of ${name}${a.state ? ` as "${a.state}"` : ''}${a.step === 'ready' ? '' : ', no longer or not yet in use'}`
  if (a.step !== 'ready') return `a picture of ${name}${a.state ? ` as "${a.state}"` : ''} that is not in use`
  const base = baseOf(library, name)
  if (base === fileOf(a.url!)) return `the base picture of ${name}`
  if (!base && !a.state) return `one of several pictures of ${name}, none of which is the base picture`
  const state = a.state ? stateOf(library, name, a.state) : undefined
  return a.state
    ? `${name} as "${a.state}"${state ? `, which differs from the base picture in this: ${state.changes}; and stays the same in this: ${state.stays}` : ''}`
    : `a view or part of ${name}, the same as on the base picture`
}

// Whether this picture of somebody was drawn from that one itself and from no other picture of them: such a one may be
// mended on itself, once, and what comes of it still counts as drawn from the same.
export function drawnStraight(library: Library, made: Made[], shows: string, source: string, file: string): boolean {
  const from = recordOf(made, file)?.from ?? []
  return (
    from.some((f) => cutFrom(made, f, source)) &&
    from.every((f) => cutFrom(made, f, source) || !picturesOf(library, shows).some((a) => same(fileOf(a.url!), f)))
  )
}

// Why this picture of somebody or something cannot be drawn yet: it has to be made from their base picture itself, or
// from that of the state it is a change of, and from no other picture of them, since each copy of a copy differs a little
// more. One that was drawn from it may go in itself, alone or beside it, for a small thing in it to be mended with the
// rest kept, and that once: what comes of it is no picture to mend again. `anew`: it is meant to become the base picture.
// `picked`: the pictures the user chose on a card. They show what the user wants, whatever they were drawn over.
export function drawnFromProblem(
  library: Library,
  { shows, state, anew }: { shows: string; state?: string | undefined; anew?: string | undefined },
  input: Record<string, unknown>,
  made: Made[] = [],
  picked: string[] = [],
): string | null {
  const wanted = (f: string): boolean => picked.some((p) => same(p, f))
  const planned = state === undefined ? undefined : stateOf(library, shows, state)
  if (state !== undefined && !planned)
    return `The plan knows no state "${state}" of ${shows}. How somebody or something looks otherwise than on their base picture, in which scenes, what changes and what stays, is written by the director into "states" of the scenes, and is the same words for everyone: pass it on with ask_director or in your report.`
  if (anew) {
    if (state !== undefined) return 'A state is never the base picture. Leave `new_base` out.'
    // Beside another source, the picture that is to go comes into the new one.
    const left = givenImages(input)
      .slice(1)
      .filter((f) => !wanted(f) && picturesOf(library, shows).some((a) => same(fileOf(a.url!), f)))
    return left.length === 0
      ? null
      : `Take ${left.join(', ')} out of \`images\`: the new base picture of ${shows} is to replace it, and all that a picture shows comes into what is made from it, whatever the prompt says it is for. Say in words what you wanted from it. Only when that picture itself is mended does it go in, as the first one.`
  }
  const base = baseOf(library, shows)
  if (!base) {
    if (picturesInUse(library, shows).length > 1)
      return `Several pictures of ${shows} are in use and none is the base: ${picturesInUse(library, shows).join(', ')}. Name one first with add_to_library (\`in_use\`, \`base\`, \`because\`).`
    return state === undefined ? null : `${shows} has no base picture yet, and "${state}" is drawn from it. Make that first and put it in use.`
  }
  const sources = planned?.of ? filesInState(library, shows, planned.of) : [base]
  const source = sources.find((s) => givenImages(input).some((f) => cutFrom(made, f, s))) ?? sources[0]
  if (!source) return `"${state}" is a change of ${shows} as "${planned!.of}", of which no picture is in use yet. Make that one first.`
  const given = givenImages(input)
  const others = given.filter((f) => !wanted(f) && !cutFrom(made, f, source) && picturesOf(library, shows).some((a) => same(fileOf(a.url!), f)))
  const once = others.length === 1 && drawnStraight(library, made, shows, source, others[0]!)
  if (once || (others.length === 0 && given.some((f) => cutFrom(made, f, source)))) return null
  return `Every picture of ${shows} is drawn from ${source} itself${planned?.of ? ` (${shows} as "${planned.of}")` : ', the base picture'}: put it into \`images\`${others.length > 0 ? `, and take out ${others.join(', ')}: a copy of a copy moves further away each time` : ''}. Say in the prompt what changes and that all else stays as in it. A picture drawn from it in which only small things are wrong can go in itself to be mended, once, with ${source} beside it or alone. When the base picture itself is wrong, say why in \`new_base\`: a new one takes everything made from the old one with it.`
}

// What makes a file out of date: the pictures and voices it was made from, near or far back, that are not in use any more
// while another one is. One in use is right as it stands, whatever it came from. `itself`: the file too, as what
// something is about to be made from.
export function replacedIn(library: Library, made: Made[], file: string, itself = false): { file: string; name: string; state: string | undefined }[] {
  const found = new Map<string, { file: string; name: string; state: string | undefined }>()
  const seen = new Set<string>()
  const walk = (f: string, own: boolean): void => {
    if (seen.has(f)) return
    seen.add(f)
    const record = recordOf(made, f)
    if (record?.asIs) return
    const a = assetOf(library, f)
    const name = a && a.media !== 'video' ? subjectOf(a) : null
    if (a && name && !own) {
      if (a.step === 'ready') return
      if (inUse(library, a) || (a.media === 'image' && baseOf(library, name))) {
        found.set(f, { file: f, name, state: a.state })
        return
      }
    }
    if (a && name && own && a.step === 'ready') return
    for (const x of record?.from ?? []) walk(x, false)
  }
  walk(file, !itself)
  return [...found.values()]
}

// What something is about to be made from and is out of date. Which pictures of `shows` may go into another picture of it
// is told by `drawnFromProblem`: of a candidate that is mended beside its base picture only the sources are looked at, and
// of what goes into a new base picture (`anew`) nothing.
export function oldAmong(library: Library, made: Made[], files: string[], shows?: string, anew = false): string[] {
  const own = shows === undefined ? [] : picturesOf(library, shows).map((a) => fileOf(a.url!))
  return files.filter((f) => {
    const mine = own.some((x) => same(x, f))
    return !(mine && anew) && replacedIn(library, made, f, !mine).length > 0
  })
}

// Whether a picture that something is wrong with goes in to be mended itself, so that what is wrong with it is what
// changes: it is a picture of the very thing and state that is made, and no base picture that others are drawn from,
// unless a new one is made in its place.
export const mendsItself = (
  library: Library,
  file: string,
  { shows, state, anew }: { shows: string | undefined; state?: string | undefined; anew?: string | undefined },
): boolean => shows !== undefined && picturesOf(library, shows).some((a) => same(fileOf(a.url!), file) && a.state === state && (anew !== undefined || !a.base))

// Everything that was made from a file, near or far, in the order it was made.
export function madeOutOf(made: Made[], files: string[]): string[] {
  const all = new Set(files)
  for (let grown = true; grown;) {
    grown = false
    for (const m of made) if (!all.has(m.file) && m.from?.some((f) => all.has(f))) grown = !!all.add(m.file)
  }
  return made.map((m) => m.file).filter((f) => all.has(f) && !files.includes(f))
}

// Everything made of a scene: its recordings and what came of them, and what was made for it.
export const madeForScene = (library: Library, made: Made[], id: string): string[] => {
  const own = made
    .filter((m) => m.file.startsWith(`renders/${id}/`) || madeOfStretch(m.from ?? [])?.scene === id || assetOf(library, m.file)?.scenes?.includes(id))
    .map((m) => m.file)
  return [...own, ...madeOutOf(made, own)]
}

const SMALL = /^renders\/(looked|compared|frames)\/|\/(review|words|set)-\d|-(sheet|frame-\d+)\.jpg$/
// Files as lines of a list, each with what it is; what an agent only took to check its own work is left out.
export const listed = (library: Library, files: string[]): string[] =>
  files
    .filter((f) => !SMALL.test(f))
    .map((f) => {
      const scenes = assetOf(library, f)?.scenes ?? []
      const role = roleOf(library, f)
      const what = [role, scenes.length > 0 && `for ${scenes.map((id) => `"${library.scenes.find((s) => s.id === id)?.title ?? id}"`).join(', ')}`]
        .filter(Boolean)
        .join('; ')
      return `- ${f}${what ? ` (${what})` : ''}`
    })

// Where a file comes from, step by step back to its roots, and everything that was made from it.
export function traced(library: Library, made: Made[], file: string): string {
  const back: string[] = []
  const told = new Set([file])
  const walk = (f: string, depth: number): void => {
    for (const x of recordOf(made, f)?.from ?? []) {
      back.push(`${'  '.repeat(depth)}${listed(library, [x])[0] ?? `- ${x}`}`)
      if (told.has(x)) continue
      told.add(x)
      walk(x, depth + 1)
    }
  }
  walk(file, 0)
  const role = roleOf(library, file)
  const out = listed(library, madeOutOf(made, [file]))
  const old = replacedIn(library, made, file)
  return [
    `${file}${role ? ` is ${role}` : ''}.`,
    back.length > 0 ? `It was made from:\n${back.join('\n')}` : 'It was made from no other file of the project.',
    ...(old.length > 0 ? [`It is out of date: ${old.map((o) => `${o.file}, a picture or voice of ${o.name}, is no longer in use`).join('; ')}.`] : []),
    out.length > 0 ? `Made from it, and affected by every change of it:\n${out.join('\n')}` : 'Nothing has been made from it.',
  ].join('\n')
}
