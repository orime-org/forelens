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

// A problem still to be dealt with before one a story reason keeps, each in the order they start.
const openFirst = (a: PhysicsProblem, b: PhysicsProblem): number => Number(!!a.waiver) - Number(!!b.waiver) || a.startFrame - b.startFrame

// One mark for the problems of a row whose frames meet, over all their frames, turned through in one box; marks of their
// own would lie over each other once each is wide enough to hit.
export function physicsMarks({ problems, staleWaivers }: PhysicsReport): PhysicsMark[] {
  const marks: PhysicsMark[] = []
  for (const p of [...problems].sort((a, b) => a.startFrame - b.startFrame)) {
    const mark = marks.find((m) => m.entityId === p.entityId && p.startFrame <= m.endFrame && m.startFrame <= p.endFrame)
    if (mark) {
      mark.endFrame = Math.max(mark.endFrame, p.endFrame)
      mark.problems.push(p)
    } else marks.push({ entityId: p.entityId, startFrame: p.startFrame, endFrame: p.endFrame, problems: [p] })
  }
  for (const m of marks) m.problems.sort(openFirst)
  const order = new Map(problems.map((p, i) => [p.entityId, i]))
  marks.sort((a, b) => order.get(a.entityId)! - order.get(b.entityId)! || a.startFrame - b.startFrame)
  return [...marks, ...staleWaivers.map((stale) => ({ entityId: stale.entityId, startFrame: stale.startFrame, endFrame: stale.endFrame, problems: [], stale }))]
}

// The problems still to be dealt with: no story reason keeps them.
export const openProblems = (report: PhysicsReport): PhysicsProblem[] => report.problems.filter((p) => !p.waiver)

// One line of the action check's list: a problem, with its mark opening on it, or a reason no longer needed.
export function physicsEntries(report: PhysicsReport): { mark: PhysicsMark; problem: PhysicsProblem | null }[] {
  return physicsMarks(report).flatMap((mark): { mark: PhysicsMark; problem: PhysicsProblem | null }[] =>
    mark.stale
      ? [{ mark, problem: null }]
      : mark.problems.map((problem) => ({
          mark: { ...mark, startFrame: problem.startFrame, endFrame: problem.endFrame, problems: [problem, ...mark.problems.filter((q) => q !== problem)] },
          problem,
        })),
  )
}
