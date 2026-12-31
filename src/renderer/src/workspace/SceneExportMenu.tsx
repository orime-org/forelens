import { useRef, useState, type JSX } from 'react'
import type { SceneTarget } from '../../../shared/export-plan.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import type { Translate } from '../i18n.js'
import type { SoundBuffers } from '../engine/sound.js'
import { fileName } from '../app/folder.js'
import { versionInUse, type Workspace } from '../app/workspace.js'
import type { SceneExport } from './scene-export.js'

// This scene's exports: its finished video, or its white model through the final cut or one camera, which waits for the
// voices of the scene.
export function SceneExportMenu({
  ws,
  bundle,
  buffers,
  job,
  t,
  onFinal,
}: {
  ws: Workspace
  bundle: SceneBundle
  buffers: SoundBuffers | null
  job: SceneExport
  t: Translate
  // Asks how the finished video is to be exported.
  onFinal(): void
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
        <button
          data-testid="export-final"
          disabled={!finished}
          title={finished ? undefined : t('export.noFinal')}
          onClick={() => {
            menu.current?.hidePopover()
            onFinal()
          }}
        >
          {t('export.final')}
        </button>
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
