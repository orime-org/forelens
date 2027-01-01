import { useEffect, useState, type JSX } from 'react'
import { EDITORS, isDraftEditor, type DraftEditor, type Editor } from '../../../shared/edit-plan.js'
import { LANGUAGES, spokenLines, untranslated, type Languages } from '../../../shared/subtitles.js'
import { sceneLabel, type Translate } from '../i18n.js'
import { fileName } from '../app/folder.js'
import { sceneBundle } from '../app/media.js'
import { versionInUse, type Workspace } from '../app/workspace.js'
import { bridge } from '../bridge.js'
import type { FilmOptions } from '../engine/export-film.js'
import type { Place } from '../engine/join-videos.js'
import { useFilmSeconds } from '../workspace/film-seconds.js'
import { filmParts, type SceneExport } from '../workspace/scene-export.js'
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

const TRANSLATED = ['en', 'zh-Hans', 'zh-Hant', 'ja', 'ko', 'es', 'fr', 'de', 'pt', 'ru', 'id', 'vi']

// Has the director write the second language of the subtitles that have none.
function AskTranslation({ first, count, t, onAsk }: { first: string; count: number; t: Translate; onAsk(text: string): void }): JSX.Element {
  const [language, setLanguage] = useState(/\p{Script=Han}/u.test(first) ? 'en' : 'zh-Hans')
  const [asked, setAsked] = useState(false)
  const names = new Intl.DisplayNames([document.documentElement.lang], { type: 'language' })
  if (asked) return <span data-testid="subtitles-asked">{t('subtitles.asked')}</span>
  return (
    <span className="row-actions">
      {t('subtitles.untranslated', { count })}
      <select data-testid="subtitles-language" value={language} onChange={(e) => setLanguage(e.target.value)}>
        {TRANSLATED.map((l) => (
          <option key={l} value={l}>
            {names.of(l)}
          </option>
        ))}
      </select>
      <button
        data-testid="subtitles-ask"
        onClick={() => {
          onAsk(t('subtitles.ask', { language: names.of(language)! }))
          setAsked(true)
        }}
      >
        {t('subtitles.askButton')}
      </button>
    </span>
  )
}

// The whole film, or one scene of it, as one MP4 or as a project of an editing program: which version of each scene goes
// into it, where its preview plays, and whether and how its subtitles come with it. The export goes on when the dialog is closed.
export function FilmExportDialog({
  ws: whole,
  sceneId,
  job,
  t,
  onAsk,
  onClose,
}: {
  ws: Workspace
  sceneId?: string
  job: SceneExport
  t: Translate
  // Says something to the director.
  onAsk(text: string): void
  onClose(): void
}): JSX.Element {
  const ws = sceneId ? { ...whole, scenes: whole.scenes.filter((s) => s.id === sceneId) } : whole
  const { width, height } = ws.project.format
  const total = useFilmSeconds(ws)
  const [place, setPlace] = useState<Place | ''>('')
  const [subtitles, setSubtitles] = useState<NonNullable<FilmOptions['subtitles']> | ''>('')
  const [picked, setPicked] = useState<Languages | null>(null)
  const [asked, setEditor] = useState<Editor | null>(null)
  const [drafts, setDrafts] = useState<DraftEditor[] | null>(null)
  useEffect(() => void bridge.draftEditors().then(setDrafts), [])
  const missing = (e: Editor): boolean => isDraftEditor(e) && drafts !== null && !drafts.includes(e)
  const editor = asked ?? EDITORS.find((e) => !missing(e))!
  const spoken = ws.scenes.flatMap((s) => {
    const sounds = sceneBundle(ws, s.id, s.files?.scene.finalCutId)?.sounds ?? []
    const lines = spokenLines(sounds)
    return lines.length > 0
      ? [{ lines, left: untranslated(sounds, s.subtitles), second: !!s.subtitles?.some((k) => k.parts.some((p) => p.second?.trim())) }]
      : []
  })
  const left = spoken.reduce((n, s) => n + s.left, 0)
  const second = spoken.some((s) => s.second)
  const languages = picked ?? (second ? 'both' : 'first')
  const mine = job.target?.kind === (sceneId ? 'final' : 'film') && (!sceneId || (job.target as { sceneId: string }).sceneId === sceneId)
  const running = mine && job.progress !== null
  const result = mine ? job.result : null
  const under = place === 'under'
  const size = !under ? `${width}×${height}` : height > width ? `${width * 2}×${height}` : `${width}×${height * 2}`
  return (
    <Dialog title={t('filmExport.title')} testId="film-export" onClose={onClose} footer={<button onClick={onClose}>{t('dialog.close')}</button>}>
      <table className="export-table">
        <tbody>
          {ws.scenes.map((s) => {
            const used = versionInUse(ws, s.id)
            const film = used?.videoUrl
            return (
              <tr key={s.id}>
                <td>{sceneLabel(t, whole.scenes.indexOf(s), s.title)}</td>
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
            <td>{t('filmExport.picture')}</td>
            <td>
              <select data-testid="film-export-place" value={place} onChange={(e) => setPlace(e.target.value as Place | '')}>
                <option value="">{t('filmExport.place.none')}</option>
                <option value="under">{t(height > width ? 'filmExport.place.aside' : 'filmExport.place.under')}</option>
                <option value="right">{t('filmExport.place.right')}</option>
                <option value="left">{t('filmExport.place.left')}</option>
              </select>
            </td>
          </tr>
          <tr>
            <td>{t('subtitles.title')}</td>
            <td>
              {spoken.length === 0 ? (
                t('subtitles.none')
              ) : (
                <span className="row-actions">
                  <select data-testid="film-export-subtitles" value={subtitles} onChange={(e) => setSubtitles(e.target.value as typeof subtitles)}>
                    <option value="">{t('filmExport.subtitles.none')}</option>
                    <option value="picture">{t('filmExport.subtitles.picture')}</option>
                    <option value="file">{t('filmExport.subtitles.file')}</option>
                  </select>
                  {second && (
                    <select data-testid="film-export-languages" value={languages} onChange={(e) => setPicked(e.target.value as Languages)}>
                      {LANGUAGES.map((l) => (
                        <option key={l} value={l}>
                          {t(`filmExport.languages.${l}`)}
                        </option>
                      ))}
                    </select>
                  )}
                </span>
              )}
              {subtitles && left > 0 && <AskTranslation first={spoken[0]!.lines[0]!.text} count={left} t={t} onAsk={onAsk} />}
            </td>
          </tr>
          <tr>
            <td>{t('filmExport.sound')}</td>
            <td>{t('filmExport.soundValue')}</td>
          </tr>
          <tr>
            <td>{t('filmExport.format')}</td>
            <td>{t('filmExport.formatValue', { size, seconds: Math.round(total) })}</td>
          </tr>
        </tbody>
      </table>
      <p className="row-actions">
        <button
          className="primary"
          disabled={job.progress !== null || filmParts(ws).length === 0}
          data-testid="film-export-mp4"
          onClick={() => job.runFilm(ws, { place: place || undefined, subtitles: subtitles || undefined, languages }, sceneId)}
        >
          {running ? t('export.running', { percent: Math.floor(job.progress! * 100) }) : t('filmExport.mp4')}
        </button>
      </p>
      <p className="row-actions">
        <select data-testid="film-export-editor" value={editor} onChange={(e) => setEditor(e.target.value as Editor)}>
          {EDITORS.map((e) => (
            <option key={e} value={e} disabled={missing(e)}>
              {t(`filmExport.editor.${e}`)}
              {missing(e) && t('filmExport.editorMissing')}
            </option>
          ))}
        </select>
        <button
          disabled={job.progress !== null || missing(editor) || filmParts(ws).length === 0}
          data-testid="film-export-edit"
          onClick={() => job.runEdit(whole, editor, languages, sceneId)}
        >
          {t('filmExport.editProject')}
        </button>
      </p>
      <p className="hint">{t('filmExport.editSound')}</p>
      <p className="hint">{t(`filmExport.editHint.${isDraftEditor(editor) ? 'draft' : editor === 'finalcut' ? 'titles' : 'srt'}`)}</p>
      {result && 'error' in result && (
        <p className="status status-error" data-testid="film-export-result">
          {t('export.failed', { reason: result.error })}
        </p>
      )}
      {result && 'file' in result && (
        <p className="row-actions" data-testid="film-export-result">
          <span className="status status-success" title={result.file}>
            {result.editor && isDraftEditor(result.editor)
              ? t('filmExport.draftDone', { name: fileName(result.file), editor: t(`filmExport.editor.${result.editor}`) })
              : t('export.done', { file: fileName(result.file) })}
          </span>
          <button data-testid="film-export-show" onClick={() => void bridge.showExport(result.file)}>
            {t('export.show')}
          </button>
        </p>
      )}
    </Dialog>
  )
}
