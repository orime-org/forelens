import { z } from 'zod'
const ShotEntrySchema = z.object({ shotId: z.string().min(1), startFrame: z.number().int().nonnegative(), cameraId: z.string().min(1) })
export type ShotEntry = z.infer<typeof ShotEntrySchema>

export const EditVersionSchema = z.object({ id: z.string().min(1), shots: z.array(ShotEntrySchema) })
export type EditVersion = z.infer<typeof EditVersionSchema>

export interface Segment extends ShotEntry {
  endFrame: number
}

export function validateEditVersion(version: EditVersion, sceneLength: number): string[] {
  const errors: string[] = []
  const { shots } = version
  if (shots.length === 0) return ['an edit version needs at least one shot']
  if (shots[0]?.startFrame !== 0) errors.push('the first shot must start at frame 0')
  const seen = new Set<string>()
  shots.forEach((shot, i) => {
    if (seen.has(shot.shotId)) errors.push(`shot id ${shot.shotId} is used twice`)
    seen.add(shot.shotId)
    const prev = shots[i - 1]
    if (prev && shot.startFrame <= prev.startFrame) errors.push(`shot ${shot.shotId} must start after shot ${prev.shotId}`)
    if (shot.startFrame >= sceneLength) errors.push(`shot ${shot.shotId} starts at or after the scene end (${sceneLength})`)
  })
  return errors
}

export function resolveSegments(version: EditVersion, sceneLength: number): Segment[] {
  return version.shots.map((shot, i) => ({ ...shot, endFrame: version.shots[i + 1]?.startFrame ?? sceneLength }))
}

export function cameraAt(version: EditVersion, sceneLength: number, frame: number): string {
  if (frame < 0 || frame >= sceneLength) throw new RangeError(`frame ${frame} is outside the scene (0-${sceneLength - 1})`)
  const segment = resolveSegments(version, sceneLength).find((s) => frame >= s.startFrame && frame < s.endFrame)
  if (!segment) throw new RangeError(`no shot covers frame ${frame}`)
  return segment.cameraId
}

export function moveCut(version: EditVersion, shotId: string, startFrame: number): EditVersion {
  const i = version.shots.findIndex((s) => s.shotId === shotId)
  if (i === -1) throw new Error(`shot ${shotId} is not in edit version ${version.id}`)
  if (i === 0 && startFrame !== 0) throw new Error('the first shot must start at frame 0')
  const prev = version.shots[i - 1]
  const next = version.shots[i + 1]
  if (prev && startFrame <= prev.startFrame) throw new Error(`shot ${shotId} must start after shot ${prev.shotId}`)
  if (next && startFrame >= next.startFrame) throw new Error(`shot ${shotId} must start before shot ${next.shotId}`)
  return { ...version, shots: version.shots.map((s) => (s.shotId === shotId ? { ...s, startFrame } : s)) }
}
