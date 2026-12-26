import type { JSX } from 'react'
import { sceneLabel, type Translate } from '../i18n.js'
import { versionInUse, type Workspace } from '../app/workspace.js'
import { Dialog } from './Dialog.js'
import { sceneBundle } from '../app/media.js'

// What the whole-film export will use: each scene's version, the music and the format. Putting the scenes together
// into one MP4 and the edit project file come with the film export (FFmpeg, research doc 8.4); until then the dialog
// says so and offers nothing it cannot do.
export function FilmExportDialog({ ws, t, onClose }: { ws: Workspace; t: Translate; onClose(): void }): JSX.Element {
  const total = ws.scenes.reduce((n, s) => n + (sceneBundle(ws, s.id)?.scene.lengthFrames ?? 0) / ws.project.format.fps, 0)
  const music = ws.scenes.some((s) => sceneBundle(ws, s.id)?.sounds.some((x) => x.track === 'music'))
  return (
    <Dialog title={t('filmExport.title')} testId="film-export" onClose={onClose} footer={<button onClick={onClose}>{t('dialog.close')}</button>}>
      <table className="export-table">
        <tbody>
          {ws.scenes.map((s, i) => {
            const used = versionInUse(ws, s.id)
            return (
              <tr key={s.id}>
                <td>{sceneLabel(t, i, s.title)}</td>
                <td className={!used || used.status === 'stale' ? 'warn' : ''}>
                  {!used
                    ? t('filmExport.previewStandIn')
                    : used.status === 'stale'
                      ? t('filmExport.versionOld', { version: used.version })
                      : t('filmExport.version', { version: used.version })}
                </td>
              </tr>
            )
          })}
          <tr>
            <td>{t('filmExport.music')}</td>
            <td>{music ? t('filmExport.musicReady') : t('filmExport.noMusic')}</td>
          </tr>
          <tr>
            <td>{t('filmExport.format')}</td>
            <td>{t('filmExport.formatValue', { seconds: Math.round(total) })}</td>
          </tr>
        </tbody>
      </table>
      <p className="row-actions">
        <button className="primary" disabled data-testid="film-export-mp4">
          {t('filmExport.mp4')}
        </button>
        <button disabled data-testid="film-export-edit">
          {t('filmExport.editProject')}
        </button>
      </p>
      <p className="hint">{t('filmExport.notYet')}</p>
    </Dialog>
  )
}
