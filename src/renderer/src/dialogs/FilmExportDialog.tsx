import type { JSX } from 'react'
import type { Translate } from '../i18n.js'
import type { Workspace } from '../app/workspace.js'
import { Dialog } from './Dialog.js'

// What the whole-film export will use: each scene's version, the music and the format. Putting the scenes together
// into one MP4 and the edit project file come with the film export (FFmpeg, research doc 8.4); until then the dialog
// says so and offers nothing it cannot do.
export function FilmExportDialog({ ws, t, onClose }: { ws: Workspace; t: Translate; onClose(): void }): JSX.Element {
  const total = ws.scenes.reduce((n, s) => n + (s.files ? s.files.scene.lengthFrames / ws.project.format.fps : 0), 0)
  const music = ws.generations.filter((g) => g.target.kind === 'music' && g.status === 'ready').at(-1)
  return (
    <Dialog title={t('filmExport.title')} testId="film-export" onClose={onClose} footer={<button onClick={onClose}>{t('dialog.close')}</button>}>
      <table className="export-table">
        <tbody>
          {ws.scenes.map((s, i) => {
            const gens = ws.generations.filter((g) => g.target.kind === 'scene' && g.target.sceneId === s.id && g.videoUrl).sort((a, b) => b.version - a.version)
            const used = gens.find((g) => g.status === 'ready') ?? gens[0]
            return (
              <tr key={s.id}>
                <td>{t('scene.chip', { n: i + 1, title: s.title })}</td>
                <td className={!used || used.status === 'stale' ? 'warn' : ''}>
                  {!used ? t('filmExport.previewStandIn') : used.status === 'stale' ? t('filmExport.versionOld', { version: used.version }) : t('filmExport.version', { version: used.version })}
                </td>
              </tr>
            )
          })}
          <tr>
            <td>{t('filmExport.music')}</td>
            <td className={music ? '' : 'warn'}>{music ? t('filmExport.musicReady') : t('filmExport.noMusic')}</td>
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
