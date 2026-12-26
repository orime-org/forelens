import { useEffect, useState } from 'react'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { fileOf } from '../../../shared/workspace/pictures.js'
import { bridge } from '../bridge.js'
import { drawShotEnds, type ShotEnds } from '../engine/cover.js'

// The pictures each shot begins and ends on, of the preview and of every finished film shown so far, drawn a moment
// after the last change; the old ones stay until then.
// `filmShown`: the address of the finished film on screen, null while it is the preview.
export function useShotEnds(bundle: SceneBundle | null, root: string | null, sceneId: string | null, filmShown: string | null): ShotEnds[] {
  const [drawnEnds, setDrawnEnds] = useState<Record<string, ShotEnds[]>>({})
  useEffect(() => setDrawnEnds({}), [sceneId])
  useEffect(() => {
    if (!bundle) return
    let gone = false
    // The window may play the project's videos by address, but reads their bytes through the app.
    const film =
      filmShown === null
        ? null
        : () =>
            root && filmShown.startsWith('forelens-file:')
              ? bridge.readProjectFile(root, fileOf(filmShown))
              : fetch(filmShown).then(async (r) => new Uint8Array(await r.arrayBuffer()))
    const timer = setTimeout(
      () =>
        void drawShotEnds(bundle, film).then(
          (ends) => gone || setDrawnEnds((all) => ({ ...all, [filmShown ?? 'preview']: ends })),
          (error: unknown) => console.error('the pictures of the shots could not be drawn', error),
        ),
      300,
    )
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [bundle, filmShown])
  return drawnEnds[filmShown ?? 'preview'] ?? []
}
