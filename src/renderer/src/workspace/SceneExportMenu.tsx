import { useRef, useState, type JSX } from 'react'
import type { ExportTarget } from '../../../shared/export-plan.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import type { Translate } from '../i18n.js'
import { bridge, messageOf } from '../bridge.js'
import { ExportProblem, exportVideo } from '../engine/export-video.js'
import type { SoundBuffers } from '../engine/sound.js'
import { fileName } from '../app/folder.js'
import type { Workspace } from '../app/workspace.js'

export interface SceneExport {
  // 0-1 while an export runs; the saved file or the failure afterwards.
  progress: number | null
  result: { file: string } | { error: string } | null
  run(target: ExportTarget, bundle: SceneBundle, buffers: SoundBuffers, root: string | null): void
}

// The white-model export of a scene, kept by the window so it survives a change of scene, page or project. The project
// folder the export started in is passed on, so switching projects while it runs still saves it there; a project
// without a folder asks where to save.
export function useSceneExport(t: Translate): SceneExport {
  const [progress, setProgress] = useState<number | null>(null)
  const [result, setResult] = useState<SceneExport['result']>(null)
  const run = (target: ExportTarget, bundle: SceneBundle, buffers: SoundBuffers, root: string | null): void => {
    setResult(null)
    setProgress(0)
    exportVideo(bundle, target, buffers, setProgress)
      .then((bytes) => bridge.saveExport(root, bundle.scene.id, target, bytes))
      .then(
        (file) => file && setResult({ file }),
        (error: unknown) => setResult({ error: error instanceof ExportProblem ? t(`export.problem.${error.code}`) : messageOf(error) }),
      )
      .finally(() => setProgress(null))
  }
  return { progress, result, run }
}

// This scene's white-model exports: the final cut, or one camera. It waits for the voices of the scene.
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
  const run = (target: ExportTarget): void => {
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
