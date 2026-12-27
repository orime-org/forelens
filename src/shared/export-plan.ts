import { z } from 'zod'
import { FILE_SAFE_ID } from './camera.js'
import { cameraAt } from './edit-version.js'
import type { SceneBundle } from './scene-file.js'

// The renderer sends this to the main process, which checks it before writing a file.
export const ExportTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('cut') }),
  z.object({ kind: z.literal('camera'), cameraId: z.string().min(1) }),
])
export type ExportTarget = z.infer<typeof ExportTargetSchema>

// Every known reason this computer cannot export; each has a sentence `export.problem.<code>` in every locale.
export const EXPORT_PROBLEM_CODES = ['noVideoEncoder', 'noAudioEncoder'] as const
export type ExportProblemCode = (typeof EXPORT_PROBLEM_CODES)[number]

// The camera used for each frame of an export.
export function exportPlan(bundle: SceneBundle, target: ExportTarget): string[] {
  const length = bundle.scene.lengthFrames
  if (target.kind === 'cut') return Array.from({ length }, (_, t) => cameraAt(bundle.cut, length, t))
  if (!bundle.cameras.some((c) => c.id === target.cameraId)) throw new Error(`${target.cameraId} is not a camera in this scene`)
  return Array.from({ length }, () => target.cameraId)
}

export function exportFileName(sceneId: string, target: ExportTarget, at: Date): string {
  const part = target.kind === 'cut' ? 'cut' : target.cameraId
  if (!FILE_SAFE_ID.test(sceneId) || !FILE_SAFE_ID.test(part)) throw new Error(`unsafe id in export name: ${sceneId}/${part}`)
  const stamp = at.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
  return `${sceneId}-${part}-${stamp}.mp4`
}
