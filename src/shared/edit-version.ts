import { z } from 'zod'
import { timedStart } from './operations.js'
import { Refusal } from './refusal.js'
import { frameOfStart, type Span } from './timing.js'
// Who makes the picture of a shot in the finished film: a video model from the white-model video, or an agent with code.
export const MAKERS = ['model', 'code'] as const
export type Maker = (typeof MAKERS)[number]
const ShotEntrySchema = z.object({
  shotId: z.string().min(1),
  startFrame: z.number().int().nonnegative(),
  cameraId: z.string().min(1),
  madeBy: z
    .enum(MAKERS)
    .optional()
    .describe(
      'How the shot is made for the finished film: "model" (a video model, also when left out) or "code" (drawn by a page you write, with render_shot). The user can change it on the storyboard.',
    ),
  jump: z
    .string()
    .min(1)
    .optional()
    .describe(
      'Only when the user themself wants the picture to jump into this shot from the same or nearly the same view: their words. Without it check_scene holds back such a cut.',
    ),
})
export type ShotEntry = z.infer<typeof ShotEntrySchema>

export const EditVersionSchema = z.object({ id: z.string().min(1), shots: z.array(ShotEntrySchema) })
export type EditVersion = z.infer<typeof EditVersionSchema>

// A cut as it is written: a shot may start with or after an action, so its cut point follows the action.
export const WrittenShotSchema = ShotEntrySchema.extend({ startFrame: ShotEntrySchema.shape.startFrame.optional(), ...timedStart })
export const WrittenEditVersionSchema = z.object({ id: z.string().min(1), shots: z.array(WrittenShotSchema) })
export type WrittenEditVersion = z.infer<typeof WrittenEditVersionSchema>

// The cut with every cut point on its frame, in the order the frames come; one that lands on the scene end or on
// another shot's frame is refused, as an action past the scene end is.
export function resolveCut(version: WrittenEditVersion, spans: Record<string, Span>, sceneLength: number): EditVersion {
  const shots = version.shots
    .map(({ after, with: alongside, ...shot }) => ({
      ...shot,
      startFrame: frameOfStart(shot, after, alongside, spans, { shot: shot.shotId, version: version.id }),
    }))
    .sort((a, b) => a.startFrame - b.startFrame)
  const first = shots[0]
  if (first && first.startFrame !== 0)
    throw new Refusal(
      'firstShot',
      { shot: first.shotId, version: version.id },
      `edit version ${version.id}: the first shot, ${first.shotId}, starts at frame ${first.startFrame}, not 0`,
    )
  shots.forEach((shot, i) => {
    const before = shots[i - 1]
    if (before && before.startFrame === shot.startFrame)
      throw new Refusal(
        'shotsTogether',
        { shot: shot.shotId, other: before.shotId, version: version.id },
        `edit version ${version.id}: shots ${before.shotId} and ${shot.shotId} start on the same frame, ${shot.startFrame}`,
      )
    if (shot.startFrame >= sceneLength)
      throw new Refusal(
        'shotPastEnd',
        { shot: shot.shotId, version: version.id },
        `edit version ${version.id}: shot ${shot.shotId} starts at or after the scene end (${sceneLength})`,
      )
  })
  const resolved = { id: version.id, shots }
  const problems = validateEditVersion(resolved, sceneLength)
  if (problems.length > 0) throw new Error(`edit version ${version.id}: ${problems.join('; ')}`)
  return resolved
}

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

// Moves a cut point; the shot keeps its id, and the result must meet every rule an edit version meets.
export function moveCut(version: EditVersion, shotId: string, startFrame: number, sceneLength: number): EditVersion {
  if (!version.shots.some((s) => s.shotId === shotId)) throw new Error(`shot ${shotId} is not in edit version ${version.id}`)
  const moved = { ...version, shots: version.shots.map((s) => (s.shotId === shotId ? { ...s, startFrame } : s)) }
  const problems = validateEditVersion(moved, sceneLength)
  if (problems.length > 0) throw new Error(problems.join('; '))
  return moved
}
