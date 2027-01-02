import { useState } from 'react'
import type { Editor, EditPlan } from '../../../shared/edit-plan.js'
import { ExportProblem, type ExportTarget, type SceneTarget } from '../../../shared/export-plan.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { fileOf } from '../../../shared/workspace/pictures.js'
import { cuesOf, type Languages } from '../../../shared/subtitles.js'
import { sceneLabel, type Translate } from '../i18n.js'
import { bridge, messageOf } from '../bridge.js'
import { exportFilm, type FilmOptions, type FilmPart } from '../engine/export-film.js'
import { exportVideo } from '../engine/export-video.js'
import { planEdit } from '../engine/plan-edit.js'
import type { SoundBuffers } from '../engine/sound.js'
import { sceneBundle, sceneSounds, soundBytes } from '../app/media.js'
import { versionInUse, type Workspace } from '../app/workspace.js'
import { bytesOf } from './film-volume.js'

export interface SceneExport {
  // 0-1 while an export runs; the saved file or the failure afterwards.
  progress: number | null
  result: { file: string; editor?: Editor } | { error: string } | null
  // What runs or ran last.
  target: ExportTarget | null
  run(target: SceneTarget, bundle: SceneBundle, buffers: SoundBuffers, root: string | null): void
  // The scenes of `ws`, the whole film or only `sceneId`.
  runFilm(ws: Workspace, options: FilmOptions, sceneId?: string): void
  // The same as a project of an editing program.
  runEdit(ws: Workspace, editor: Editor, languages: Languages, sceneId?: string): void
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

// The same scenes as the clips and sounds they are made of. `all`: every scene of the film, by which they are numbered.
async function editOf(
  ws: Workspace,
  all: Workspace['scenes'],
  title: string,
  languages: Languages,
  t: Translate,
  onProgress: (done: number) => void,
): Promise<EditPlan> {
  const { root, source, format } = ws.project
  const inFolder = (url: string): string => (root && url.startsWith('forelens-file:') ? fileOf(url) : url)
  const scenes = ws.scenes.flatMap((s) => {
    const bundle = sceneBundle(ws, s.id, s.files?.scene.finalCutId)
    const url = versionInUse(ws, s.id)?.videoUrl
    if (!url && !bundle) return []
    const number = all.findIndex((a) => a.id === s.id)
    return [
      {
        name: `${String(number + 1).padStart(2, '0')}-${s.title.trim() || sceneLabel(t, number, '')}`,
        film: url ? inFolder(url) : null,
        bundle,
        cues: (said: Parameters<FilmPart['cues']>[0]) => (bundle ? cuesOf(bundle.sounds, s.subtitles, url ?? 'preview', said) : []),
      },
    ]
  })
  return planEdit(
    scenes,
    { title, ...format },
    {
      read: (file) => (root && !/^[a-z-]+:/i.test(file) ? bridge.readProjectFile(root, file) : bytesOf(root, file)),
      sound: (sound) => ({ file: root && sound.file ? `audio/${sound.file}` : null, read: () => soundBytes(sound, source) }),
      apart: async (wav, spoken) => {
        const files = root ? await bridge.soundApart(root, wav, spoken) : null
        if (!files) return null
        const read = (f: string | null): Promise<Uint8Array> | null => (f ? bridge.readProjectFile(root!, f) : null)
        return { voice: await read(files.voice), rest: await read(files.rest), effects: await read(files.effects), music: await read(files.music) }
      },
      folder: root !== null,
      joined: root ? await bridge.joinedFiles(root) : {},
    },
    {
      languages,
      tracks: {
        ...{ dialogue: t('timeline.dialogue'), narration: t('timeline.narration'), sfx: t('timeline.sfx'), music: t('timeline.music') },
        ...{ ambience: t('filmExport.editAmbience'), whole: t('filmExport.editWhole') },
      },
      preview: t('filmExport.editPreview'),
    },
    onProgress,
  )
}

const languagesOf = (ws: Workspace): Languages => (ws.scenes.some((s) => s.subtitles?.some((k) => k.parts.some((p) => p.second?.trim()))) ? 'both' : 'first')
const targetOf = (ws: Workspace, sceneId?: string): ExportTarget => (sceneId ? { kind: 'final', sceneId } : { kind: 'film', title: ws.project.title })

// Saves the film, or one scene of it, as one video, as the export dialog does; where it is.
export async function saveFilmOf(
  ws: Workspace,
  { languages, ...options }: Omit<FilmOptions, 'languages'> & { languages: Languages | null },
  sceneId?: string,
): Promise<string | null> {
  const own = sceneId ? { ...ws, scenes: ws.scenes.filter((s) => s.id === sceneId) } : ws
  const { film, srt } = await exportFilm(filmParts(own), ws.project.format, () => undefined, { ...options, languages: languages ?? languagesOf(own) })
  return bridge.saveExport(ws.project.root, targetOf(ws, sceneId), film, srt)
}

// Saves the film, or one scene of it, as a project of an editing program; where it is, or null when the user gave no place.
// Without `languages`, its subtitles come in both where there is a second one.
export function saveEditOf(
  ws: Workspace,
  editor: Editor,
  languages: Languages | null,
  t: Translate,
  onProgress: (done: number) => void,
  sceneId?: string,
): Promise<string | null> {
  const own = sceneId ? { ...ws, scenes: ws.scenes.filter((s) => s.id === sceneId) } : ws
  const title = [ws.project.title, ...(sceneId ? own.scenes.map((s) => s.title.trim() || s.id) : [])].join('-')
  return editOf(own, ws.scenes, title, languages ?? languagesOf(own), t, onProgress).then((plan) => bridge.saveEdit(ws.project.root, editor, plan))
}

// The export of a scene's white model or of the whole film, one at a time, kept by the window so it survives a change of scene, page or project. The project
// folder the export started in is passed on, so switching projects while it runs still saves it there; a project
// without a folder asks where to save.
export function useSceneExport(t: Translate): SceneExport {
  const [progress, setProgress] = useState<number | null>(null)
  const [result, setResult] = useState<SceneExport['result']>(null)
  const [target, setTarget] = useState<ExportTarget | null>(null)
  const begin = (target: ExportTarget, save: Promise<string | null>, editor?: Editor): void => {
    setResult(null)
    setProgress(0)
    setTarget(target)
    save
      .then(
        (file) => file && setResult({ file, ...(editor ? { editor } : {}) }),
        (error: unknown) => setResult({ error: error instanceof ExportProblem ? t(`export.problem.${error.code}`) : messageOf(error) }),
      )
      .finally(() => setProgress(null))
  }
  const start = (root: string | null, target: ExportTarget, make: Promise<{ film: Uint8Array; srt: string | null }>): void =>
    begin(
      target,
      make.then(({ film, srt }) => bridge.saveExport(root, target, film, srt)),
    )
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
    runFilm: (ws, options, sceneId) => start(ws.project.root, targetOf(ws, sceneId), exportFilm(filmParts(ws), ws.project.format, setProgress, options)),
    runEdit: (ws, editor, languages, sceneId) => begin(targetOf(ws, sceneId), saveEditOf(ws, editor, languages, t, setProgress, sceneId), editor),
  }
}
