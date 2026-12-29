import { useRef, useState, type JSX } from 'react'
import { ExportProblem, type ExportTarget, type SceneTarget } from '../../../shared/export-plan.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import type { Translate } from '../i18n.js'
import { bridge, messageOf } from '../bridge.js'
import type { Corner } from '../engine/join-videos.js'
import { exportFilm, type FilmPart } from '../engine/export-film.js'
import { exportVideo } from '../engine/export-video.js'
import type { SoundBuffers } from '../engine/sound.js'
import { fileName } from '../app/folder.js'
import { sceneBundle, sceneSounds } from '../app/media.js'
import { versionInUse, type Workspace } from '../app/workspace.js'
import { bytesOf } from './film-volume.js'

export interface SceneExport {
  // 0-1 while an export runs; the saved file or the failure afterwards.
  progress: number | null
  result: { file: string } | { error: string } | null
  // What runs or ran last.
  film: boolean
  run(target: SceneTarget, bundle: SceneBundle, buffers: SoundBuffers, root: string | null): void
  // The finished video of a scene with its preview in the corner.
  runBeside(ws: Workspace, sceneId: string, corner: Corner): void
  runFilm(ws: Workspace, beside?: Corner): void
}

// What the whole film is put together from, scene after scene: the finished video in use, or the preview of the final
// cut. A scene with neither has nothing to show.
export const filmParts = (ws: Workspace): FilmPart[] =>
  ws.scenes.flatMap((s): FilmPart[] => {
    const bundle = sceneBundle(ws, s.id, s.files?.scene.finalCutId)
    const film = versionInUse(ws, s.id)?.videoUrl
    if (film) return [{ video: () => bytesOf(ws.project.root, film), bundle }]
    return bundle ? [{ video: null, bundle, sounds: () => sceneSounds(bundle, ws.project.source) }] : []
  })

// The export of a scene's white model or of the whole film, one at a time, kept by the window so it survives a change of scene, page or project. The project
// folder the export started in is passed on, so switching projects while it runs still saves it there; a project
// without a folder asks where to save.
export function useSceneExport(t: Translate): SceneExport {
  const [progress, setProgress] = useState<number | null>(null)
  const [result, setResult] = useState<SceneExport['result']>(null)
  const [film, setFilm] = useState(false)
  const start = (root: string | null, target: ExportTarget, make: Promise<Uint8Array>): void => {
    setResult(null)
    setProgress(0)
    setFilm(target.kind === 'film')
    make
      .then((bytes) => bridge.saveExport(root, target, bytes))
      .then(
        (file) => file && setResult({ file }),
        (error: unknown) => setResult({ error: error instanceof ExportProblem ? t(`export.problem.${error.code}`) : messageOf(error) }),
      )
      .finally(() => setProgress(null))
  }
  return {
    progress,
    result,
    film,
    run: (target, bundle, buffers, root) => start(root, { ...target, sceneId: bundle.scene.id }, exportVideo(bundle, target, buffers, setProgress)),
    runBeside: (ws, sceneId, corner) =>
      start(
        ws.project.root,
        { kind: 'beside', sceneId },
        exportFilm(filmParts({ ...ws, scenes: ws.scenes.filter((s) => s.id === sceneId) }), ws.project.format, setProgress, corner),
      ),
    runFilm: (ws, beside) =>
      start(ws.project.root, { kind: 'film', title: ws.project.title }, exportFilm(filmParts(ws), ws.project.format, setProgress, beside)),
  }
}

// This scene's exports: its white model through the final cut or one camera, or its finished video beside the preview. It waits for the voices of the scene.
export function SceneExportMenu({
  ws,
  bundle,
  buffers,
  job,
  t,
}: {
  ws: Workspace
  bundle: SceneBundle
  buffers: SoundBuffers | null
  job: SceneExport
  t: Translate
}): JSX.Element {
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  const { progress, result } = job
  const finished = versionInUse(ws, bundle.scene.id)?.videoUrl
  const run = (target: SceneTarget): void => {
    menu.current?.hidePopover()
    if (buffers) job.run(target, bundle, buffers, ws.project.root)
  }
  return (
    <>
      {result &&
        ('file' in result ? (
          <span className="status status-success" data-testid="export-result" title={result.file}>
            {t('export.done', { file: fileName(result.file) })}
          </span>
        ) : (
          <span className="status status-error" data-testid="export-result" title={t('export.failed', { reason: result.error })}>
            {t('export.failed', { reason: result.error })}
          </span>
        ))}
      <button data-testid="export" disabled={progress !== null || !buffers} className={open ? 'open' : ''} popoverTarget="export-menu">
        {progress === null ? t('toolbar.export') : t('export.running', { percent: Math.floor(progress * 100) })}
      </button>
      <div ref={menu} id="export-menu" popover="auto" className="menu" data-testid="export-menu" onToggle={(e) => setOpen(e.newState === 'open')}>
        <button data-testid="export-cut" onClick={() => run({ kind: 'cut' })}>
          {t('export.whiteModel')}
        </button>
        <div className="menu-caption">{t('export.beside')}</div>
        {(['right', 'left'] as const).map((corner) => (
          <button
            key={corner}
            data-testid={`export-beside-${corner}`}
            disabled={!finished}
            title={finished ? undefined : t('export.noFinal')}
            onClick={() => {
              menu.current?.hidePopover()
              job.runBeside(ws, bundle.scene.id, corner)
            }}
          >
            {t(`export.beside.${corner}`)}
          </button>
        ))}
        <div className="menu-caption">{t('export.eachCamera')}</div>
        {bundle.cameras.map((c) => (
          <button key={c.id} data-testid={`export-${c.id}`} onClick={() => run({ kind: 'camera', cameraId: c.id })}>
            {c.id}
          </button>
        ))}
      </div>
    </>
  )
}
