import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { resolveSegments } from '../shared/edit-version.js'
import { mediaOf } from '../shared/made-files.js'
import {
  baseOf,
  filesInState,
  picturesOf,
  fileOf,
  subjectOf,
  isCharacter,
  isPlace,
  picturesInUse,
  readLibrary,
  seenIn,
  statesIn,
  thingsIn,
  type Library,
} from '../shared/workspace/pictures.js'
import { assetOf, roleOf } from '../shared/workspace/roots.js'
import { SET, viewsAsNow } from '../shared/workspace/standing.js'
import { madeOfStretch } from '../shared/workspace/white-model.js'
import { causesOf, changesOf } from './scene-review.js'
import { lastLookedAt, lookAt, lookedSince, notedBefore, savedAt, wrongWith, type Look } from './film-review.js'
import { planIn } from './plan.js'
import { wayOf } from './own-look.js'
import { wholeFilm, type Owned } from './owners.js'
import { ofThings } from './things-look.js'
import { thingBlind } from './whole-film.js'
import { byKey, DIRECTOR } from '../shared/review.js'
import { inOwnWords } from './actors.js'
import type { Judge } from './judging.js'
import { fileSeconds } from './gateway.js'
import { loadRecords } from './chat-log.js'
import { madeFiles, madeFrom } from './made-by.js'
import { type Studio, write, showsNow, comparedFile, namesInSet, placedIn, weighed } from './studio.js'
import { measuredIn, stillIn } from './frames-measured.js'
import { countShots, shotLists } from './counting.js'
import { heardIn, clipSheets, spread, edges, givenFiles, besideIt } from './clip-input.js'

export interface MadeThing {
  title: string
  prompt: string
  from: string[]
  scenes: string[]
  scene?: string | undefined
  shows?: string | undefined
  // Why it takes the place of the base picture there is.
  anew?: string | undefined
}
// What several tries are tries of. A picture of one moment of a scene is painted over the still of it, and is told by
// that still whatever each try is called; a still that shows something else since is another subject.
const STILL = /^renders\/([^/]+)\/([^/]+)-frame-\d+\.jpg$/
// The scenes whose stills these files hold: a picture painted over one shows that scene, whether or not anybody says so.
export const scenesOfStills = (library: Pick<Library, 'scenes'>, files: string[]): string[] => [
  ...new Set(files.flatMap((f) => library.scenes.flatMap((s) => (STILL.exec(f)?.[1] === s.id ? [s.id] : [])))),
]
// The stills that the pictures a new one is made from were painted over themselves: one that is mended on itself still has
// to agree with the white model it was first held against.
export const stillsBehind = (root: string, from: string[]): string[] =>
  [...new Set(from.flatMap((f) => (f.startsWith('generated/') ? madeFrom(root, f) : [])))].filter(
    (f) => (SET.test(f) || STILL.test(f)) && !from.includes(f) && existsSync(join(root, f)),
  )
// What the picture of a moment is held against besides what it was made from: the picture that settles the looks of
// everyone, the place and every thing of its scenes, and the newest picture of each other camera of them. A clip is given
// them together, and what they show differently jumps in it.
export function besideMoment(
  root: string,
  library: Library,
  scenes: string[],
  inSet: string[],
  prompt: string,
  from: string[],
): { mark: string; file: string }[] {
  const names = [...new Set([...scenes.flatMap((id) => seenIn(library, id, inSet)), ...thingsIn(library, scenes, inSet, prompt)])]
  const settled = names.flatMap((name) => statesIn(library, name, scenes).flatMap((state) => filesInState(library, name, state)))
  const own = new Set(from.flatMap((f) => STILL.exec(f)?.slice(1, 3).join('/') ?? []))
  const others = new Map<string, string>()
  for (const { file, from: of = [] } of madeFiles(root)) {
    const camera = of.flatMap((f) => (scenes.includes(STILL.exec(f)?.[1] ?? '') ? [STILL.exec(f)!.slice(1, 3).join('/')] : []))[0]
    if (camera && !own.has(camera) && mediaOf(file) === 'image' && file.startsWith('generated/') && !roleOf(library, file) && existsSync(join(root, file)))
      others.set(camera, file)
  }
  return [...settled.map((file) => ({ mark: '', file })), ...[...others.values()].map((file) => ({ mark: 'Another moment of the same scene:', file }))]
}
// How clips came out that were made from some of the pictures that are sent again: the try before, and for the other
// pictures the newest clip of any scene. A judge of the words would otherwise have to guess what they bring into a clip.
export function tryBefore(root: string, subject: string, sent: string[]): { files: string[]; pictures: string[] } {
  const own = lastLookedAt(root, subject).find((f) => mediaOf(f) === 'video')
  const others = madeFiles(root).flatMap((m) => (mediaOf(m.file) === 'video' && m.file !== own ? [m.file] : []))
  const open = new Set(sent.filter((f) => mediaOf(f) === 'image'))
  const seen: { files: string[]; pictures: string[] } = { files: [], pictures: [] }
  for (const clip of [...(own ? [own] : []), ...others.reverse()]) {
    if (open.size === 0) break
    const again = madeFrom(root, clip).filter((f) => open.has(f))
    const stem = basename(clip).replace(/\.\w+$/, '')
    const sheets = Array.from({ length: 9 }, (_, i) => `renders/looked/${stem}-${i + 1}.jpg`).filter((f) => existsSync(join(root, f)))
    if (again.length === 0 || sheets.length === 0) continue
    for (const f of again) open.delete(f)
    const which = clip === own ? 'the try before this one' : 'a clip of this film'
    seen.files.push(`Not given to the model: ${clip}, ${which}, was made from ${again.join(', ')} too.`)
    seen.pictures.push(...sheets.map((f) => `${f}: how ${which} came out`))
  }
  return seen
}
// What the picture of a place or thing is held against besides its base picture: the set it stands in as the white model
// has it, with the size of everything there, and the pictures in use of the place and of what stands in it. A clip is
// given all of them, and where they build one thing differently it takes now this one and now that.
export function besideCast(root: string, studio: Studio, library: Library, name: string): { given: { mark: string; file: string }[]; sizes: string[] } {
  if (isCharacter(library, name)) return { given: [], sizes: [] }
  const scenes = library.scenes.filter(({ id, set }) => set && (set.name === name || thingsIn(library, [id], namesInSet(studio, root, id)).includes(name)))
  const stills = madeFiles(root).filter((m) => SET.test(m.file) && existsSync(join(root, m.file)))
  const given: { mark: string; file: string }[] = []
  const sizes: string[] = []
  for (const place of new Set(scenes.map((s) => s.set!.name))) {
    const { id } = scenes.find((s) => s.set!.name === place)!
    const of = stills.filter((m) => m.file.startsWith(`renders/${id}/`))
    for (const n of [1, 2]) {
      const still = of.findLast((m) => m.file.includes(`/set-${n}`))
      if (still) given.push({ mark: `The white model of "${place}":`, file: still.file })
    }
    const names = place === name ? thingsIn(library, [id], namesInSet(studio, root, id)) : [place]
    given.push(...names.flatMap((x) => picturesInUse(library, x)).map((file) => ({ mark: 'In use beside it:', file })))
    try {
      const { scene, names: called, shapes } = studio.bundle(root, id)
      const built = Object.entries(scene.entities).flatMap(([e, { kind }]) =>
        kind === 'character' ? [] : [`${called[e] ?? e} ${shapes[e]!.size.join(' x ')}`],
      )
      if (built.length > 0) sizes.push(`What stands in the white model of "${place}", width x height x depth in metres: ${built.join('; ')}`)
    } catch {
      // no set yet, so nothing it could go against
    }
  }
  return { given, sizes }
}
export function subjectOfMade(root: string, m: Pick<MadeThing, 'title' | 'scene' | 'shows' | 'from'>, media: string): string {
  // A thing drawn beside the still of the set it stands in is no view of the place.
  const thing = !!m.shows && !isPlace(readLibrary(loadRecords(root)), m.shows)
  const still =
    media === 'image' && !m.scene ? m.from.find((f) => ((!thing && SET.test(f)) || (!m.shows && STILL.test(f))) && existsSync(join(root, f))) : undefined
  if (still)
    return `${SET.test(still) ? 'view' : 'moment'} ${still} ${createHash('sha256')
      .update(readFileSync(join(root, still)))
      .digest('hex')
      .slice(0, 8)}`
  return `${media} ${m.scene ?? m.shows ?? m.title}`
}

// Who is asked to look at themself: whoever plays the one it shows, and everybody of the film seen or heard in a clip;
// in one that belongs to no scene, made to get a voice, whoever's picture it was made from. A picture of a moment is left
// to the clip that is made from it.
export function playersIn(library: Library, made: Pick<MadeThing, 'shows' | 'scene' | 'scenes' | 'prompt' | 'from'>, media: string, inSet: string[]): string[] {
  if (made.shows) return isCharacter(library, made.shows) ? [made.shows] : []
  if (media !== 'video') return []
  if (made.scenes.length === 0)
    return library.agents.flatMap((a) =>
      a.boundEntityId && picturesOf(library, a.boundEntityId).some((x) => made.from.includes(fileOf(x.url!))) ? [a.boundEntityId] : [],
    )
  const all = [...new Set(made.scenes.flatMap((id) => seenIn(library, id, inSet)))].filter((name) => isCharacter(library, name))
  return made.scene ? all : all.filter((name) => made.prompt.includes(name))
}
// The things and the places of a clip with the pictures of theirs it was made from; one that is only named has its base
// picture. Whoever is played looks at themself.
export function looksIn(library: Library, made: Pick<MadeThing, 'scenes' | 'prompt' | 'from'>, inSet: string[]): { name: string; files: string[] }[] {
  const shown = made.from.flatMap((f) => assetOf(library, f) ?? []).flatMap((a) => (a.media === 'image' ? (subjectOf(a) ?? []) : []))
  const names = [...new Set([...shown, ...thingsIn(library, made.scenes, inSet, made.prompt).filter((n) => made.prompt.includes(n))])]
  return names.flatMap((name) => {
    if (isCharacter(library, name)) return []
    const given = picturesOf(library, name)
      .map((a) => fileOf(a.url!))
      .filter((f) => made.from.includes(f))
    const files = given.length > 0 ? given : [baseOf(library, name) ?? []].flat()
    return files.length > 0 ? [{ name, files }] : []
  })
}
// The clip a sound was made for, as pictures: each sound has its moment in it.
async function seenWith(root: string, studio: Studio, keep: (file: string, bytes: Uint8Array) => string, from: string[]): Promise<string[]> {
  const clip = from.find((f) => mediaOf(f) === 'video')
  if (!clip) return []
  const moments = Array.from({ length: Math.ceil(fileSeconds(root, clip) * 4) }, (_, i) => i / 4)
  const taken = await clipSheets(root, studio, keep, `renders/looked/${basename(clip).replace(/\.\w+$/, '')}-sound`, clip, spread(moments, 45))
  return taken.map((p) => `${p}: what is seen in the clip this is the sound of; whatever is heard has to come at the moment it is seen to happen`)
}
// Runs somebody's look at what is their own as their own work, and gives what they said: an actor by the name of their
// character, the others by THINGS or DIRECTOR.
export type AsActor = (name: string, title: string, look: (judge: Judge) => Promise<string>) => Promise<string>

// Somebody's look at what is their own in something that was made, as their own work.
async function theirLook(
  root: string,
  studio: Studio,
  look: Look,
  own: Owned,
  asActor: AsActor,
  more: { pictures: string[]; given: string[] } = { pictures: [], given: [] },
): Promise<string> {
  const said = await asActor(own.name, look.title, async (self) => {
    const mine = {
      ...look,
      subject: `own ${own.name} ${look.subject}`,
      own,
      pictures: [...look.pictures, ...more.pictures],
      given: [...look.given, ...more.given],
    }
    const found = await lookAt(root, mine, self)
    return inOwnWords([found.open, found.left], found.proposed, (key) => studio.text(key))
  })
  return `${studio.text(`gen.looked.own${byKey(own.name)}`, { name: own.name })}\n${said}`
}
// The director looks last at the clip of a scene, once nobody else has anything severe left; empty when it is not their turn.
export async function directorLooks(root: string, studio: Studio, look: Look, asActor: AsActor | undefined): Promise<string> {
  if (!asActor || look.shots.length === 0 || look.plan.scenes.length === 0 || look.files.some((f) => wrongWith(root, f))) return ''
  return theirLook(root, studio, look, { name: DIRECTOR, about: wholeFilm(planIn(loadRecords(root))), of: 'clip' }, asActor)
}

// Has somebody who did not make it look at and read what is heard of what came back, whoever plays in it look at themself,
// and the one who has the places, things and sounds at those; at the scene of a clip the director looks last, once nothing
// severe is left. Says what they found, in the words of a report. Nothing for the full size of a clip that was looked at as
// a sample.
export async function lookAtMade(
  root: string,
  studio: Studio,
  judge: Judge,
  made: MadeThing,
  saved: string[],
  by: { key: string; agentId: string },
  asActor?: AsActor,
): Promise<string> {
  const media = saved.map(mediaOf).find((m) => m === 'video' || m === 'image' || m === 'audio')
  const files = saved.filter((f) => mediaOf(f) === media)
  if (!media || !made.prompt) return ''
  const keep = (file: string, bytes: Uint8Array): string => write(root, file, bytes)
  const text = (key: string): string => studio.text(key)
  try {
    const pictures: string[] = media === 'image' ? [...files] : []
    const shots: string[] = []
    const causes: string[] = []
    const counted: string[] = []
    let unheard = ''
    const heard: string[] = []
    if (media !== 'image')
      for (const file of files) {
        const words = await heardIn(root, studio, file, by).catch((error: unknown) => {
          unheard = `\n${studio.text('gen.looked.unheard', { reason: error instanceof Error ? error.message : String(error) })}`
          return ''
        })
        if (words !== '') heard.push(words ?? 'Nothing: it has no sound.')
      }
    for (const file of media === 'video' ? files : []) {
      const stem = `renders/looked/${basename(file).replace(/\.\w+$/, '')}`
      const seconds = fileSeconds(root, file)
      const stretch = madeOfStretch(made.from)
      const b = stretch && studio.bundle(root, stretch.scene)
      const fps = b?.fps ?? 24
      // The scene as it was when the clip was made; changed since, it says nothing about the clip.
      const same = !!b && made.from.some((f) => f.includes('-white') && showsNow(f, b))
      const start = stretch?.from ?? 0
      const segments = same ? resolveSegments(b.cut, b.scene.lengthFrames).filter((x) => x.startFrame < stretch!.to && x.endFrame > start) : []
      const second = (frame: number): number => Math.min(Math.max(0, frame - start) / fps, seconds - 1 / fps)
      const changes = same ? changesOf(b).changes.filter((c) => c.frames[0]! >= start && c.frames[0]! < stretch!.to) : []
      const half = Array.from({ length: Math.ceil(seconds * 2) }, (_, i) => i / 2)
      const moments = [...new Set([...half, ...changes.flatMap((c) => c.frames.map(second))].map((at) => Math.round(at * 100) / 100))]
        .sort((x, y) => x - y)
        .filter((at, i, all) => at < seconds && (i === 0 || at - all[i - 1]! > 0.08))
      pictures.push(...(await clipSheets(root, studio, keep, stem, file, spread(moments, 63))))
      if (same) {
        for (const frame of edges(segments)) {
          const at = Math.round(second(frame) * 100) / 100
          pictures.push(
            `${keep(comparedFile(file, at), await studio.window({ kind: 'photographShot', root, sceneId: stretch!.scene, camera: null, frame, over: file, at }))} (${at} s: the white model at the left, the clip with its outlines in red at the right)`,
          )
        }
        causes.push(...causesOf(root, stretch!.scene, b))
        const seen = await countShots(studio, root, stretch!.scene, b)
        if (seen) counted.push(...shotLists(seen, b.fps, start, stretch!.to))
      }
      pictures.push(...(await measuredIn(root, studio, file, same ? segments.slice(1).map((x) => second(x.startFrame)) : null)))
      const parts = segments.length > 0 ? segments.map((x) => ({ from: second(x.startFrame), to: second(x.endFrame) })) : [{ from: 0, to: seconds }]
      pictures.push(...(await stillIn(root, studio, keep, stem, file, parts)))
      shots.push(
        ...(segments.length > 0
          ? segments.map((x, i) => `Shot ${i + 1} of the clip, ${second(x.startFrame).toFixed(1)}-${second(x.endFrame).toFixed(1)} s.`)
          : ['The clip.']),
      )
    }
    // A sound nobody could listen to cannot be judged.
    if (media === 'audio' && heard.length === 0) return unheard.trim()
    // Every picture of one person or place shows the same one.
    const library = readLibrary(loadRecords(root))
    const beside = media === 'image' && made.shows ? picturesInUse(library, made.shows).filter((f) => !files.includes(f) && !made.from.includes(f)) : []
    const base = made.shows ? baseOf(library, made.shows) : null
    const mine = [...new Set([...(base && media === 'image' ? [base] : []), ...made.from.filter((f) => mediaOf(f) === 'image'), ...beside])]
      .filter((f) => !files.includes(f))
      .map((file) => ({ mark: file === base && made.anew ? `Until now, and to be replaced because "${made.anew}", so that much may differ:` : '', file }))
    const set = media === 'image' && made.shows ? besideCast(root, studio, library, made.shows) : { given: [], sizes: [] }
    const inSet = made.scenes.flatMap((id) => namesInSet(studio, root, id))
    const moment = media === 'image' && !made.shows ? besideMoment(root, library, made.scenes, inSet, made.prompt, made.from) : []
    // Furniture that was moved since the base picture was made is where these have it.
    if (moment.length > 0)
      moment.push(...viewsAsNow(library, madeFiles(root), placedIn(studio, root, library, made.scenes)).map((file) => ({ mark: '', file })))
    const behind =
      media === 'image' ? stillsBehind(root, made.from).map((file) => ({ mark: 'The white model that what it was made from was painted over:', file })) : []
    const around = [...behind, ...moment, ...set.given]
    const given = [...mine, ...around.filter((m, i) => !files.includes(m.file) && ![...mine, ...around.slice(0, i)].some((x) => x.file === m.file))]
    const called = made.scene && library.scenes.find((s) => s.id === made.scene)?.title
    // As small as a film shows a thing, and by no name, which would tell what it is.
    const seenSmall = async (f: string): Promise<string> => {
      const { nativeImage } = await import('electron')
      const image = nativeImage.createFromPath(join(root, f))
      const { width, height } = image.getSize()
      const small = image.resize({ ...(width > height ? { width: 400 } : { height: 400 }), quality: 'best' })
      return keep(`renders/looked/${createHash('sha256').update(f).digest('hex').slice(0, 8)}.jpg`, new Uint8Array(small.toJPEG(90)))
    }
    const thing = media === 'image' && made.shows && !isCharacter(library, made.shows) && !isPlace(library, made.shows)
    const look: Look = {
      subject: subjectOfMade(root, made, media),
      cast: !!made.shows,
      title: made.shows ?? called ?? made.title,
      files,
      prompt: made.prompt,
      pictures,
      heard: heard.length > 0 ? heard.join('\n\n') : null,
      given: [
        ...(await givenFiles(root, studio, keep, given)).files,
        ...set.sizes,
        ...(media === 'video' ? await besideIt(root, studio, keep, made.from, files) : []),
        ...(media === 'audio' ? await seenWith(root, studio, keep, made.from) : []),
      ],
      plan: planIn(loadRecords(root), made.scenes),
      shots,
      counted,
      causes,
      looks: media === 'video' ? looksIn(library, made, inSet) : [],
      told: thing
        ? await Promise.all(files.map(seenSmall))
            .then((small) => thingBlind(small, text('review.blind'), judge))
            .catch(() => undefined) // it is looked at all the same
        : undefined,
    }
    const film = planIn(loadRecords(root))
    const about = (name: string): string =>
      `You play ${library.assets.find((a) => subjectOf(a) === name)?.label ?? name}\n\nYour way through the film:\n${wayOf(film, name)}`
    const of: NonNullable<Look['own']>['of'] =
      media === 'audio' || (media === 'video' && made.scenes.length === 0) ? 'voice' : media === 'video' ? 'clip' : 'picture'
    const inScene = media === 'video' && made.scenes.length > 0
    const theirs = (own: Owned, more?: { pictures: string[]; given: string[] }): Promise<string> => theirLook(root, studio, look, own, asActor!, more)
    const things = asActor && (inScene || (media === 'image' && made.shows && !isCharacter(library, made.shows)))
    const [{ open, left }, ...selves] = await Promise.all([
      lookAt(root, look, judge),
      ...(asActor ? playersIn(library, made, media, inSet) : []).map((name) => theirs({ name, about: about(name), of })),
      ...(things
        ? [
            ofThings(root, studio, keep, library, made, media, by)
              .then(({ own: mine, ...more }) => theirs(mine, more))
              .catch((error: unknown) => studio.text('gen.looked.failed', { reason: error instanceof Error ? error.message : String(error) })),
          ]
        : []),
    ])
    selves.push(await directorLooks(root, studio, look, asActor))
    const points = left ? left.split(/\n(?=- \[)/) : []
    const major = points.filter((p) => !p.startsWith('- [minor]')).join('\n')
    const minor = points.filter((p) => p.startsWith('- [minor]')).length
    const before = called ? notedBefore(root, called) : ''
    const parts = [
      open ? `${text('gen.looked.wrong')}\n${weighed(open, text)}` : points.length === 0 && text('gen.looked.right'),
      major && `${text(media === 'image' && made.shows ? 'gen.looked.picture' : 'gen.looked.small')}\n${weighed(major, text)}`,
      minor > 0 && studio.text('gen.looked.minor', { count: minor }),
      before && `${text('gen.looked.before')}\n${weighed(before, text)}`,
      ...selves,
    ].filter(Boolean)
    return `${parts.join('\n\n')}${unheard}`
  } catch (error) {
    return studio.text('gen.looked.failed', { reason: error instanceof Error ? error.message : String(error) })
  }
}

// Why a picture cannot go into use; null when nothing severe is wrong with it. One that came back from generate was
// looked at then, and one an agent drew by code or cut out itself is looked at now, wherever it saved it; the user's own
// files are theirs. `over`: it takes the place of one that clips were made from, all of which are then made again, so
// something major holds it back too, unless `because` says what is worse in that one.
export async function notForUse(
  root: string,
  studio: Studio,
  judge: Judge,
  file: string,
  as: { title: string; shows: string; cut?: string | undefined; anew?: string | undefined; over?: boolean; because?: string | undefined },
  agentId: string,
): Promise<string | null> {
  if (mediaOf(file) !== 'image' || file.startsWith('assets/')) return null
  const known = madeFiles(root).find((m) => m.file.normalize() === file.normalize())
  const own = !file.startsWith('generated/') || !!as.cut || !known || !!known.own
  if (own && !lookedSince(root, file, savedAt(root, file)))
    await lookAtMade(
      root,
      studio,
      judge,
      {
        title: as.title,
        prompt: `(${as.cut ? `Cut out of ${as.cut}` : 'Drawn by code'}, so there are no words. It is to be the picture of ${as.shows} that every clip is given.)`,
        from: as.cut ? [as.cut] : madeFrom(root, file),
        scenes: [],
        shows: as.shows,
        anew: as.anew,
      },
      [file],
      { key: '', agentId },
    )
  return wrongWith(root, file, as.over && !as.because)
}
