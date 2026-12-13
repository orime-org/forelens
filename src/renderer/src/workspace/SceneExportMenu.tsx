import { useState, type JSX } from 'react'
import type { ExportTarget } from '../../../shared/export-plan.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import type { Translate } from '../i18n.js'
import { bridge } from '../bridge.js'
import { ExportProblem, exportVideo } from '../engine/export-video.js'
import type { SoundBuffers } from '../engine/sound.js'
import { fileName } from '../app/folder.js'
import type { Workspace } from '../app/workspace.js'

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

// This scene's white-model exports: the final cut, or one camera. The project folder the export started in is passed
// on, so switching projects while it runs still saves it there; a project without a folder asks where to save.
export function SceneExportMenu({ ws, bundle, buffers, t }: { ws: Workspace; bundle: SceneBundle; buffers: SoundBuffers; t: Translate }): JSX.Element {
  const [open, setOpen] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [result, setResult] = useState<{ file: string } | { error: string } | null>(null)
  async function run(target: ExportTarget): Promise<void> {
    const root = ws.project.root
    setOpen(false)
    setResult(null)
    setProgress(0)
    try {
      const bytes = await exportVideo(bundle, target, buffers, setProgress)
      const file = await bridge.saveExport(root, target, bytes)
      if (file) setResult({ file })
    } catch (error) {
      setResult({ error: error instanceof ExportProblem ? t(`export.problem.${error.code}`) : messageOf(error) })
    } finally {
      setProgress(null)
    }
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
      <div className="anchor">
        <button data-testid="export" disabled={progress !== null} className={open ? 'open' : ''} onClick={() => setOpen(!open)}>
          {progress === null ? t('toolbar.export') : t('export.running', { percent: Math.floor(progress * 100) })}
        </button>
        {open && (
          <div className="export-menu">
            <button data-testid="export-cut" onClick={() => void run({ kind: 'cut' })}>
              {t('export.whiteModel')}
            </button>
            <div className="menu-caption">{t('export.eachCamera')}</div>
            {bundle.cameras.map((c) => (
              <button key={c.id} data-testid={`export-${c.id}`} onClick={() => void run({ kind: 'camera', cameraId: c.id })}>
                {c.id}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
