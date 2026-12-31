import { useEffect, useState } from 'react'
import { levelsAmong, ratio, type Span } from '../../../shared/loudness.js'
import { plannedSpans, spokenLines } from '../../../shared/subtitles.js'
import { fileOf } from '../../../shared/workspace/pictures.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { sceneBundle } from '../app/media.js'
import { versionShown, type Workspace } from '../app/workspace.js'
import { bridge } from '../bridge.js'
import { filmSound } from '../engine/join-videos.js'

// The window may play the project's videos by address, but reads their bytes through the app.
export const bytesOf = (root: string | null, film: string): Promise<Uint8Array> =>
  root && film.startsWith('forelens-file:') ? bridge.readProjectFile(root, fileOf(film)) : fetch(film).then(async (r) => new Uint8Array(await r.arrayBuffer()))

type FilmSound = Awaited<ReturnType<typeof filmSound>>
// Listened to anew when the lines it should hold are others.
const heardAs = (film: string, bundle: SceneBundle | null): string =>
  `${film}\n${JSON.stringify(spokenLines(bundle?.sounds ?? []).map((s) => [s.id, s.startFrame, s.text]))}`

// How loud the finished film of a scene plays, 1 as it is, so that the voices of all scenes are equally loud, and when its
// lines are said, null until that is known. Every film is measured once, from when the first of them is looked at, the one
// on screen before the others.
// ponytail: the quietest scene stands and the others go down to it, since a video element cannot play louder than its
// file; the export of the whole film is where they are brought up to the level of the voices.
export function useFilmSound(ws: Workspace, sceneId: string | null): { volume: number; said: Record<string, Span> | null } {
  const [heard, setHeard] = useState<Record<string, FilmSound>>({})
  const films = ws.scenes.flatMap((s) => {
    const film = versionShown(ws, s.id)?.videoUrl
    return film ? [{ id: s.id, film, bundle: sceneBundle(ws, s.id) }] : []
  })
  const keys = films.map((f) => heardAs(f.film, f.bundle))
  const looking = sceneId !== null
  useEffect(() => {
    if (!looking) return
    let gone = false
    void (async () => {
      for (const { film, bundle } of [...films].sort((a, b) => Number(b.id === sceneId) - Number(a.id === sceneId))) {
        if (gone) return
        const key = heardAs(film, bundle)
        if (!bundle || key in heard) continue
        const sound = await bytesOf(ws.project.root, film)
          .then((bytes) => filmSound(bytes, bundle.sounds, bundle.fps))
          .catch(() => ({ level: null, said: plannedSpans(bundle.sounds, bundle.fps) }))
        if (!gone) setHeard((all) => ({ ...all, [key]: sound }))
      }
    })()
    return () => {
      gone = true
    }
  }, [looking, keys.join('\n'), ws.project.root])
  const own = films.findIndex((f) => f.id === sceneId)
  const said = heard[keys[own] ?? '']?.said ?? null
  // As it is until all are measured: the sound changes once and not with every film.
  if (own < 0 || keys.some((k) => !(k in heard))) return { volume: 1, said }
  const all = levelsAmong(keys.map((k) => heard[k]!.level))
  return { volume: ratio(all[own]! - Math.max(...all)), said }
}
