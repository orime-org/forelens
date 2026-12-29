import { useEffect, useState } from 'react'
import { sceneBundle } from '../app/media.js'
import { versionInUse, type Workspace } from '../app/workspace.js'

// How long the whole film is: each scene as long as its finished video, or as its white model while it has none.
export function useFilmSeconds(ws: Workspace): number {
  const [seconds, setSeconds] = useState<Record<string, number>>({})
  const films = ws.scenes.flatMap((s) => versionInUse(ws, s.id)?.videoUrl ?? [])
  useEffect(() => {
    for (const url of films) {
      const video = document.createElement('video')
      video.preload = 'metadata'
      video.onloadedmetadata = () => setSeconds((all) => ({ ...all, [url]: video.duration }))
      video.src = url
    }
  }, [films.join('\n')])
  return ws.scenes.reduce((n, s) => {
    const film = seconds[versionInUse(ws, s.id)?.videoUrl ?? '']
    return n + (film ?? (sceneBundle(ws, s.id, s.files?.scene.finalCutId)?.scene.lengthFrames ?? 0) / ws.project.format.fps)
  }, 0)
}
