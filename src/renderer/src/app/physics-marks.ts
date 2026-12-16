import type { PhysicsProblem, PhysicsReport, Waiver } from '../../../shared/physics.js'

// A place on the timeline where the physics check has something to say: the problems on those frames, the one the mark
// stands for first, or a story reason that is no longer needed.
export interface PhysicsMark {
  entityId: string
  startFrame: number
  endFrame: number
  problems: PhysicsProblem[]
  stale?: Waiver
}

// A mark stands for a problem still to be dealt with as long as it has one.
const openFirst = (a: PhysicsProblem, b: PhysicsProblem): number => Number(!!a.waiver) - Number(!!b.waiver)

export function physicsMarks({ problems, staleWaivers }: PhysicsReport): PhysicsMark[] {
  const marks: PhysicsMark[] = []
  for (const p of problems) {
    const { entityId, startFrame, endFrame } = p
    const same = (q: PhysicsProblem): boolean => q.startFrame === startFrame && q.endFrame === endFrame
    if (marks.some((m) => m.entityId === entityId && m.startFrame === startFrame && m.endFrame === endFrame)) continue
    const met = problems.filter((q) => q.entityId === entityId && q.startFrame <= endFrame && startFrame <= q.endFrame)
    marks.push({ entityId, startFrame, endFrame, problems: [...met.filter(same).sort(openFirst), ...met.filter((q) => !same(q)).sort(openFirst)] })
  }
  return [...marks, ...staleWaivers.map((stale) => ({ entityId: stale.entityId, startFrame: stale.startFrame, endFrame: stale.endFrame, problems: [], stale }))]
}

// The problems still to be dealt with: no story reason keeps them.
export const openProblems = (report: PhysicsReport): PhysicsProblem[] => report.problems.filter((p) => !p.waiver)

// One line of the action check's list: a problem, with its mark opening on it, or a reason no longer needed.
export function physicsEntries(report: PhysicsReport): { mark: PhysicsMark; problem: PhysicsProblem | null }[] {
  return physicsMarks(report).flatMap((mark): { mark: PhysicsMark; problem: PhysicsProblem | null }[] =>
    mark.stale
      ? [{ mark, problem: null }]
      : mark.problems.filter((p) => p.startFrame === mark.startFrame && p.endFrame === mark.endFrame).map((problem) => ({ mark: { ...mark, problems: [problem, ...mark.problems.filter((q) => q !== problem)] }, problem })),
  )
}
