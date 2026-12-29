import { useState, type JSX } from 'react'
import { sceneLabel, type Translate } from '../i18n.js'
import { fileName } from '../app/folder.js'
import { versionInUse, type Workspace } from '../app/workspace.js'
import { bridge } from '../bridge.js'
import type { Corner } from '../engine/join-videos.js'
import { useFilmSeconds } from '../workspace/film-seconds.js'
import { filmParts, type SceneExport } from '../workspace/SceneExportMenu.js'
import { Dialog } from './Dialog.js'

// The size a clip was made in, so that the user sees which scenes are still small samples.
function ClipSize({ url }: { url: string }): JSX.Element {
  const [size, setSize] = useState('')
  return (
    <>
      {size && ` · ${size}`}
      <video hidden muted preload="metadata" src={url} onLoadedMetadata={(e) => setSize(`${e.currentTarget.videoWidth}×${e.currentTarget.videoHeight}`)} />
    </>
  )
}

// The whole film as one MP4: which version of each scene goes into it, and in what format. The export goes on when the
// dialog is closed.
export function FilmExportDialog({ ws, job, t, onClose }: { ws: Workspace; job: SceneExport; t: Translate; onClose(): void }): JSX.Element {
  const { width, height } = ws.project.format
  const total = useFilmSeconds(ws)
  const [beside, setBeside] = useState<Corner | ''>('')
  const running = job.film && job.progress !== null
  const result = job.film ? job.result : null
  return (
    <Dialog title={t('filmExport.title')} testId="film-export" onClose={onClose} footer={<button onClick={onClose}>{t('dialog.close')}</button>}>
      <table className="export-table">
        <tbody>
          {ws.scenes.map((s, i) => {
            const used = versionInUse(ws, s.id)
            const film = used?.videoUrl
            return (
              <tr key={s.id}>
                <td>{sceneLabel(t, i, s.title)}</td>
                <td className={!film || used.status === 'stale' ? 'warn' : ''}>
                  {!film
                    ? t(s.files ? 'filmExport.previewStandIn' : 'filmExport.empty')
                    : used.status === 'stale'
                      ? t('filmExport.versionOld', { version: used.version })
                      : t('filmExport.version', { version: used.version })}
                  {film && <ClipSize url={film} />}
                </td>
              </tr>
            )
          })}
          <tr>
            <td>{t('filmExport.sound')}</td>
            <td>{t('filmExport.soundValue')}</td>
          </tr>
          <tr>
            <td>{t('filmExport.format')}</td>
            <td>{t('filmExport.formatValue', { size: `${width}×${height}`, seconds: Math.round(total) })}</td>
          </tr>
          <tr>
            <td>{t('export.beside')}</td>
            <td>
              <select data-testid="film-export-beside" value={beside} onChange={(e) => setBeside(e.target.value as Corner | '')}>
                <option value="">{t('filmExport.noBeside')}</option>
                <option value="right">{t('export.beside.right')}</option>
                <option value="left">{t('export.beside.left')}</option>
              </select>
            </td>
          </tr>
        </tbody>
      </table>
      <p className="row-actions">
        <button
          className="primary"
          disabled={job.progress !== null || filmParts(ws).length === 0}
          data-testid="film-export-mp4"
          onClick={() => job.runFilm(ws, beside || undefined)}
        >
          {running ? t('export.running', { percent: Math.floor(job.progress! * 100) }) : t('filmExport.mp4')}
        </button>
        <button disabled data-testid="film-export-edit">
          {t('filmExport.editProject')}
        </button>
      </p>
      {result && 'error' in result && (
        <p className="status status-error" data-testid="film-export-result">
          {t('export.failed', { reason: result.error })}
        </p>
      )}
      {result && 'file' in result && (
        <p className="row-actions" data-testid="film-export-result">
          <span className="status status-success" title={result.file}>
            {t('export.done', { file: fileName(result.file) })}
          </span>
          <button data-testid="film-export-show" onClick={() => void bridge.showExport(result.file)}>
            {t('export.show')}
          </button>
        </p>
      )}
      <p className="hint">{t('filmExport.notYet')}</p>
    </Dialog>
  )
}
