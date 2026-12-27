import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { resolveSegments } from '../shared/edit-version.js'
import { mediaOf } from '../shared/made-files.js'
import { baseOf, filesInState, picturesInUse, readLibrary, seenIn, statesIn, thingsIn, type Library } from '../shared/workspace/pictures.js'
import { roleOf } from '../shared/workspace/roots.js'
import { viewsAsNow } from '../shared/workspace/standing.js'
import { madeOfStretch } from '../shared/workspace/white-model.js'
import { causesOf, changesOf } from './scene-review.js'
import { lookAt, notedBefore, planIn } from './film-review.js'
import type { Judge } from './judging.js'
import { fileSeconds } from './gateway.js'
import { loadRecords } from './chat-log.js'
import { madeFiles } from './made-by.js'
import { type Studio, write, sceneMark, comparedFile, namesInSet, placedIn, weighed } from './studio.js'
import { heardIn, clipSheets, spread, edges, givenFiles, besideIt } from './clip-input.js'

export interface MadeThing {
  title: string
  prompt: string
  from: string[]
  scenes: string[]
  scene?: string | undefined
  shows?: string | undefined
}
// What several tries are tries of. A picture of one moment of a scene is painted over the still of it, and is told by
// that still whatever each try is called; a still that shows something else since is another subject.
const STILL = /^renders\/([^/]+)\/([^/]+)-frame-\d+\.jpg$/
// So is a view of a place, over the still of its set; it is told by that still too, and not counted with the other views.
const SET = /^renders\/[^/]+\/set-[^/]*\.jpg$/
// The scenes whose stills these files hold: a picture painted over one shows that scene, whether or not anybody says so.
export const scenesOfStills = (library: Pick<Library, 'scenes'>, files: string[]): string[] => [
  ...new Set(files.flatMap((f) => library.scenes.flatMap((s) => (STILL.exec(f)?.[1] === s.id ? [s.id] : [])))),
]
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
export function subjectOfMade(root: string, m: Pick<MadeThing, 'title' | 'scene' | 'shows' | 'from'>, media: string): string {
  const still = media === 'image' && !m.scene ? m.from.find((f) => (SET.test(f) || (!m.shows && STILL.test(f))) && existsSync(join(root, f))) : undefined
  if (still)
    return `${SET.test(still) ? 'view' : 'moment'} ${still} ${createHash('sha256')
      .update(readFileSync(join(root, still)))
      .digest('hex')
      .slice(0, 8)}`
  return `${media} ${m.scene ?? m.shows ?? m.title}`
}

// Has somebody who did not make it look at and read what is heard of what came back, and says what they found, in the
// words of a report. Nothing for the full size of a clip that was looked at as a sample.
export async function lookAtMade(
  root: string,
  studio: Studio,
  judge: Judge,
  made: MadeThing,
  saved: string[],
  by: { key: string; agentId: string },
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
      const same = !!b && made.from.some((f) => f.includes('-white') && f.endsWith(`-${sceneMark(b)}.mp4`))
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
      }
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
    const own = [...new Set([...(base && media === 'image' ? [base] : []), ...made.from.filter((f) => mediaOf(f) === 'image'), ...beside])]
      .filter((f) => !files.includes(f))
      .map((file) => ({ mark: '', file }))
    const inSet = made.scenes.flatMap((id) => namesInSet(studio, root, id))
    const moment = media === 'image' && !made.shows ? besideMoment(root, library, made.scenes, inSet, made.prompt, made.from) : []
    // Furniture that was moved since the base picture was made is where these have it.
    if (moment.length > 0)
      moment.push(...viewsAsNow(library, madeFiles(root), placedIn(studio, root, library, made.scenes)).map((file) => ({ mark: '', file })))
    const given = [...own, ...moment.filter((m, i) => !files.includes(m.file) && ![...own, ...moment.slice(0, i)].some((x) => x.file === m.file))]
    const called = made.scene && library.scenes.find((s) => s.id === made.scene)?.title
    const { open, left } = await lookAt(
      root,
      {
        subject: subjectOfMade(root, made, media),
        cast: !!made.shows,
        title: made.shows ?? called ?? made.title,
        files,
        prompt: made.prompt,
        pictures,
        heard: heard.length > 0 ? heard.join('\n\n') : null,
        given: [...(await givenFiles(root, studio, keep, given)).files, ...(media === 'video' ? await besideIt(root, studio, keep, made.from, files) : [])],
        plan: planIn(loadRecords(root), made.scenes),
        shots,
        causes,
      },
      judge,
    )
    const points = left ? left.split(/\n(?=- \[)/) : []
    const major = points.filter((p) => !p.startsWith('- [minor]')).join('\n')
    const minor = points.filter((p) => p.startsWith('- [minor]')).length
    const before = called ? notedBefore(root, called) : ''
    const parts = [
      open ? `${text('gen.looked.wrong')}\n${weighed(open, text)}` : points.length === 0 && text('gen.looked.right'),
      major && `${text(media === 'image' && made.shows ? 'gen.looked.picture' : 'gen.looked.small')}\n${weighed(major, text)}`,
      minor > 0 && studio.text('gen.looked.minor', { count: minor }),
      before && `${text('gen.looked.before')}\n${weighed(before, text)}`,
    ].filter(Boolean)
    return `${parts.join('\n\n')}${unheard}`
  } catch (error) {
    return studio.text('gen.looked.failed', { reason: error instanceof Error ? error.message : String(error) })
  }
}
