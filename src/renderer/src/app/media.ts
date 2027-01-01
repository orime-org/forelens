import { useEffect, useMemo, useState } from 'react'
import { cutOf, toBundle, type SceneBundle } from '../../../shared/scene-file.js'
import type { Sound } from '../../../shared/sound.js'
import { readingSample } from '../../../shared/samples/reading.js'
import { bridge } from '../bridge.js'
import { loadSoundBuffers, type SoundBuffers } from '../engine/sound.js'
import { shownNames } from './crew.js'
import type { Workspace } from './workspace.js'

// One audio context for the window; sounds of every scene decode into it.
let sharedContext: AudioContext | null = null
export function audioContext(): AudioContext {
  sharedContext ??= new AudioContext({ latencyHint: 'interactive' })
  return sharedContext
}

// The sample film's sound files come with the sample; a project folder's come from its audio/ folder.
const sampleAudio = (file: string): Promise<Uint8Array> => {
  const bytes = readingSample().audioFiles[file]
  return bytes ? Promise.resolve(bytes) : Promise.reject(new Error(`no sample sound ${file}`))
}

// A scene as the stage and timeline show it, with the edit version picked for it in this window.
export function sceneBundle(ws: Workspace, sceneId: string, cutId?: string): SceneBundle | null {
  const scene = ws.scenes.find((s) => s.id === sceneId)
  if (!scene?.files) return null
  const bundle = toBundle(ws.project.format, scene.files.scene, scene.files.prefabs)
  const id = cutId ?? ws.ui.cutBySceneId[sceneId] ?? scene.files.scene.finalCutId
  const version = scene.files.scene.editVersions.find((v) => v.id === id)
  const cut = version ? cutOf(bundle, version) : bundle.cut
  const { before } = scene.files
  return { ...bundle, cut, ...(before?.length ? { before } : {}), names: shownNames(ws, scene.files.scene.entities) }
}

// The bytes of a sound; a line without a voice of its own is read by the computer.
export const soundBytes = ({ file, text, speaker, voice }: Sound, source: Workspace['project']['source']): Promise<Uint8Array> =>
  !file ? bridge.getVoice({ text, speaker, voice }) : source === 'folder' ? bridge.getAudio(file) : sampleAudio(file)

// The sounds of a scene, decoded.
export const sceneSounds = (bundle: SceneBundle, source: Workspace['project']['source']): Promise<SoundBuffers> =>
  loadSoundBuffers(audioContext(), bundle.sounds, (s) => soundBytes(s, source))

export function useSceneMedia(ws: Workspace | null, sceneId: string | null): { bundle: SceneBundle | null; buffers: SoundBuffers | null } {
  const cutId = ws && sceneId ? ws.ui.cutBySceneId[sceneId] : undefined
  const files = ws?.scenes.find((s) => s.id === sceneId)?.files
  const names = ws && files ? JSON.stringify(shownNames(ws, files.scene.entities)) : ''
  // Rebuilt only when the stored scene, a name or the picked edit version changes, so the stage keeps its world otherwise.
  const bundle = useMemo(() => (ws && sceneId ? sceneBundle(ws, sceneId, cutId) : null), [files, names, cutId, sceneId, ws?.project.format])
  const [buffers, setBuffers] = useState<{ key: string; buffers: SoundBuffers } | null>(null)
  const source = ws?.project.source
  const key = `${ws?.project.id}/${sceneId}`
  useEffect(() => {
    if (!bundle || !source) return
    let live = true
    void sceneSounds(bundle, source).then((b) => live && setBuffers({ key, buffers: b }))
    return () => {
      live = false
    }
  }, [bundle?.sounds, source, key])
  return { bundle, buffers: buffers?.key === key ? buffers.buffers : null }
}
