import { useEffect, useState } from 'react'
import { levelsAmong, ratio, spokenSpans } from '../../../shared/loudness.js'
import { fileOf } from '../../../shared/workspace/pictures.js'
import { sceneBundle } from '../app/media.js'
import { versionShown, type Workspace } from '../app/workspace.js'
import { bridge } from '../bridge.js'
import { filmLevel } from '../engine/join-videos.js'

// The window may play the project's videos by address, but reads their bytes through the app.
export const bytesOf = (root: string | null, film: string): Promise<Uint8Array> =>
  root && film.startsWith('forelens-file:') ? bridge.readProjectFile(root, fileOf(film)) : fetch(film).then(async (r) => new Uint8Array(await r.arrayBuffer()))

// How loud the finished film of a scene plays, 1 as it is, so that the voices of all scenes are equally loud. Every film
// is measured once, from when the first of them is looked at.
// ponytail: the quietest scene stands and the others go down to it, since a video element cannot play louder than its
// file; the export of the whole film is where they are brought up to the level of the voices.
export function useFilmVolume(ws: Workspace, sceneId: string | null): number {
  const [levels, setLevels] = useState<Record<string, number | null>>({})
  const films = ws.scenes.flatMap((s) => {
    const film = versionShown(ws, s.id)?.videoUrl
    return film ? [{ id: s.id, film }] : []
  })
  const looking = sceneId !== null
  useEffect(() => {
    if (!looking) return
    let gone = false
    void (async () => {
      for (const { id, film } of films) {
        if (gone) return
        const bundle = film in levels ? null : sceneBundle(ws, id)
        if (!bundle) continue
        const level = await bytesOf(ws.project.root, film)
          .then((bytes) => filmLevel(bytes, spokenSpans(bundle.sounds, bundle.fps)))
          .catch(() => null)
        if (!gone) setLevels((all) => ({ ...all, [film]: level }))
      }
    })()
    return () => {
      gone = true
    }
  }, [looking, films.map((f) => f.film).join('\n'), ws.project.root])
  const own = films.findIndex((f) => f.id === sceneId)
  // As it is until all are measured: the sound changes once and not with every film.
  if (own < 0 || films.some((f) => !(f.film in levels))) return 1
  const all = levelsAmong(films.map((f) => levels[f.film]!))
  return ratio(all[own]! - Math.max(...all))
}
