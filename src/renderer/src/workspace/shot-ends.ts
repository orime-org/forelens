import { useEffect, useMemo, useState } from 'react'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { fileOf } from '../../../shared/workspace/pictures.js'
import { sceneBundle } from '../app/media.js'
import { versionShown, type Workspace } from '../app/workspace.js'
import { bridge } from '../bridge.js'
import { drawShotEnds, type ShotEnds } from '../engine/cover.js'

type Drawn = Record<string, ShotEnds[]>
const NONE: ShotEnds[] = []
const keyOf = (sceneId: string, film: string | null): string => `${sceneId} ${film ?? 'preview'}`

// `film`: the address of the finished film the pictures are taken from, null for the preview.
function useDrawn(
  bundle: SceneBundle | null,
  root: string | null,
  sceneId: string | null,
  film: string | null,
  keep: (key: string, ends: ShotEnds[]) => void,
): void {
  useEffect(() => {
    if (!bundle || !sceneId) return
    let gone = false
    // The window may play the project's videos by address, but reads their bytes through the app.
    const bytes =
      film === null
        ? null
        : () =>
            root && film.startsWith('forelens-file:')
              ? bridge.readProjectFile(root, fileOf(film))
              : fetch(film).then(async (r) => new Uint8Array(await r.arrayBuffer()))
    const timer = setTimeout(
      () =>
        void drawShotEnds(bundle, bytes).then(
          (ends) => gone || keep(keyOf(sceneId, film), ends),
          (error: unknown) => console.error('the pictures of the shots could not be drawn', error),
        ),
      300,
    )
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [bundle, film])
}

// The finished film of the scene after this one, made ready while this one is on screen so that it follows without a gap.
function filmAfter(ws: Workspace, sceneId: string | null): { sceneId: string; film: string } | null {
  const next = ws.scenes[ws.scenes.findIndex((s) => s.id === sceneId) + 1]?.id
  const film = next && versionShown(ws, next)?.videoUrl
  return film ? { sceneId: next, film } : null
}

// The pictures each shot begins and ends on, of the preview or the finished film on screen, drawn a moment after the
// last change; the old ones stay until then. Those of the finished film played next are drawn ahead,
// and that film's address comes with them.
export function useShotEnds(ws: Workspace, bundle: SceneBundle | null, sceneId: string | null, film: string | null): [ShotEnds[], nextFilm: string | null] {
  const next = film === null ? null : filmAfter(ws, sceneId)
  const [drawn, setDrawn] = useState<Drawn>({})
  const keep = (key: string, ends: ShotEnds[]): void => setDrawn((all) => ({ ...all, [key]: ends }))
  const nextId = next?.sceneId ?? null
  const nextFiles = ws.scenes.find((s) => s.id === nextId)?.files
  const nextBundle = useMemo(() => (nextId ? sceneBundle(ws, nextId) : null), [nextId, nextFiles, nextId && ws.ui.cutBySceneId[nextId], ws.project.format])
  useDrawn(bundle, ws.project.root, sceneId, film, keep)
  useDrawn(nextBundle, ws.project.root, nextId, next?.film ?? null, keep)
  return [(sceneId && drawn[keyOf(sceneId, film)]) || NONE, next?.film ?? null]
}
