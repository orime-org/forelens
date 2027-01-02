import { z } from 'zod'
import { FILE_SAFE_ID } from './camera.js'
import { cameraAt } from './edit-version.js'
import type { SceneBundle } from './scene-file.js'

// The renderer sends this to the main process, which checks it before writing a file.
export const ExportTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('cut'), sceneId: z.string() }),
  z.object({ kind: z.literal('camera'), sceneId: z.string(), cameraId: z.string().min(1) }),
  // A scene's finished video, by itself or with its preview.
  z.object({ kind: z.literal('final'), sceneId: z.string() }),
  // The whole film, called what the project is called.
  z.object({ kind: z.literal('film'), title: z.string() }),
])
export type ExportTarget = z.infer<typeof ExportTargetSchema>
// What of one scene is drawn: its final cut, or one camera.
export type SceneTarget = { kind: 'cut' } | { kind: 'camera'; cameraId: string }

// Every known reason this computer cannot export; each has a sentence `export.problem.<code>` in every locale.
export const EXPORT_PROBLEM_CODES = ['noVideoEncoder', 'noAudioEncoder', 'drawingLost'] as const
export type ExportProblemCode = (typeof EXPORT_PROBLEM_CODES)[number]

export class ExportProblem extends Error {
  constructor(readonly code: ExportProblemCode) {
    super(code)
  }
}

// The camera used for each frame of an export.
export function exportPlan(bundle: SceneBundle, target: SceneTarget): string[] {
  const length = bundle.scene.lengthFrames
  if (target.kind === 'cut') return Array.from({ length }, (_, t) => cameraAt(bundle.cut, length, t))
  if (!bundle.cameras.some((c) => c.id === target.cameraId)) throw new Error(`${target.cameraId} is not a camera in this scene`)
  return Array.from({ length }, () => target.cameraId)
}

const stampOf = (at: Date): string => at.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
// A name for what is exported of the whole film, that any system takes.
export const exportName = (title: string, at: Date, part = ''): string =>
  `${
    title
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'film'
  }${part}-${stampOf(at)}`

export function exportFileName(target: ExportTarget, at: Date): string {
  if (target.kind === 'film') return `${exportName(target.title, at)}.mp4`
  const { sceneId } = target
  const part = target.kind === 'camera' ? target.cameraId : target.kind
  if (!FILE_SAFE_ID.test(sceneId) || !FILE_SAFE_ID.test(part)) throw new Error(`unsafe id in export name: ${sceneId}/${part}`)
  return `${sceneId}-${part}-${stampOf(at)}.mp4`
}
