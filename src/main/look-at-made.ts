import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { resolveSegments } from '../shared/edit-version.js'
import { mediaOf } from '../shared/made-files.js'
import { baseOf, picturesInUse, readLibrary } from '../shared/workspace/pictures.js'
import { madeOfStretch } from '../shared/workspace/white-model.js'
import { causesOf, changesOf } from './scene-review.js'
import { lookAt, notedBefore, planIn } from './film-review.js'
import type { Judge } from './judging.js'
import { fileSeconds } from './gateway.js'
import { loadRecords } from './chat-log.js'
import { type Studio, write, sceneMark, comparedFile, weighed } from './studio.js'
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
const STILL = /^renders\/[^/]+\/[^/]+-frame-\d+\.jpg$/
export function subjectOfMade(root: string, m: Pick<MadeThing, 'title' | 'scene' | 'shows' | 'from'>, media: string): string {
  const still = media === 'image' && !m.scene && !m.shows ? m.from.find((f) => STILL.test(f) && existsSync(join(root, f))) : undefined
  if (still)
    return `moment ${still} ${createHash('sha256')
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
    const given = [...new Set([...(base && media === 'image' ? [base] : []), ...made.from.filter((f) => mediaOf(f) === 'image'), ...beside])]
      .filter((f) => !files.includes(f))
      .map((file) => ({ mark: '', file }))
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
