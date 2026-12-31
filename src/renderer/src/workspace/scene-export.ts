import { useState } from 'react'
import { ExportProblem, type ExportTarget, type SceneTarget } from '../../../shared/export-plan.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { cuesOf } from '../../../shared/subtitles.js'
import type { Translate } from '../i18n.js'
import { bridge, messageOf } from '../bridge.js'
import { exportFilm, type FilmOptions, type FilmPart } from '../engine/export-film.js'
import { exportVideo } from '../engine/export-video.js'
import type { SoundBuffers } from '../engine/sound.js'
import { sceneBundle, sceneSounds } from '../app/media.js'
import { versionInUse, type Workspace } from '../app/workspace.js'
import { bytesOf } from './film-volume.js'

export interface SceneExport {
  // 0-1 while an export runs; the saved file or the failure afterwards.
  progress: number | null
  result: { file: string } | { error: string } | null
  // What runs or ran last.
  target: ExportTarget | null
  run(target: SceneTarget, bundle: SceneBundle, buffers: SoundBuffers, root: string | null): void
  // The scenes of `ws`, the whole film or only `sceneId`.
  runFilm(ws: Workspace, options: FilmOptions, sceneId?: string): void
}

// What the whole film is put together from, scene after scene: the finished video in use, or the preview of the final
// cut. A scene with neither has nothing to show.
export const filmParts = (ws: Workspace): FilmPart[] =>
  ws.scenes.flatMap((s): FilmPart[] => {
    const bundle = sceneBundle(ws, s.id, s.files?.scene.finalCutId)
    const film = versionInUse(ws, s.id)?.videoUrl
    const cues: FilmPart['cues'] = (said) => (bundle ? cuesOf(bundle.sounds, s.subtitles, film ?? 'preview', said) : [])
    if (film) return [{ video: () => bytesOf(ws.project.root, film), bundle, cues }]
    return bundle ? [{ video: null, bundle, sounds: () => sceneSounds(bundle, ws.project.source), cues }] : []
  })

// The export of a scene's white model or of the whole film, one at a time, kept by the window so it survives a change of scene, page or project. The project
// folder the export started in is passed on, so switching projects while it runs still saves it there; a project
// without a folder asks where to save.
export function useSceneExport(t: Translate): SceneExport {
  const [progress, setProgress] = useState<number | null>(null)
  const [result, setResult] = useState<SceneExport['result']>(null)
  const [target, setTarget] = useState<ExportTarget | null>(null)
  const start = (root: string | null, target: ExportTarget, make: Promise<{ film: Uint8Array; srt: string | null }>): void => {
    setResult(null)
    setProgress(0)
    setTarget(target)
    make
      .then(({ film, srt }) => bridge.saveExport(root, target, film, srt))
      .then(
        (file) => file && setResult({ file }),
        (error: unknown) => setResult({ error: error instanceof ExportProblem ? t(`export.problem.${error.code}`) : messageOf(error) }),
      )
      .finally(() => setProgress(null))
  }
  return {
    progress,
    result,
    target,
    run: (target, bundle, buffers, root) =>
      start(
        root,
        { ...target, sceneId: bundle.scene.id },
        exportVideo(bundle, target, buffers, setProgress).then((film) => ({ film, srt: null })),
      ),
    runFilm: (ws, options, sceneId) =>
      start(
        ws.project.root,
        sceneId ? { kind: 'final', sceneId } : { kind: 'film', title: ws.project.title },
        exportFilm(filmParts(ws), ws.project.format, setProgress, options),
      ),
  }
}
