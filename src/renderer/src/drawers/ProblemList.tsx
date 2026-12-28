import type { JSX } from 'react'
import { problemText } from '../../../shared/physics-text.js'
import type { physicsEntries, PhysicsMark } from '../app/physics-marks.js'
import { anchorOf, type Anchor } from '../dialogs/pointed-dialog.js'
import type { Translate } from '../i18n.js'

// What the physics check found in a scene, one line each, opening on its place in the scene.
export function ProblemList({
  found,
  names,
  whose,
  t,
  onProblem,
}: {
  found: ReturnType<typeof physicsEntries>
  names: Record<string, string>
  // Whether each line says whose problem it is.
  whose: boolean
  t: Translate
  onProblem(mark: PhysicsMark, at: Anchor): void
}): JSX.Element {
  return (
    <ul className="problem-list">
      {found.map(({ mark, problem }) => {
        const waiver = problem?.waiver ?? mark.stale
        return (
          <li key={problem ? `${problem.entityId}-${problem.detail}-${problem.otherId ?? ''}-${problem.startFrame}` : mark.stale!.id}>
            <button data-testid="problem-item" onClick={(e) => onProblem(mark, anchorOf(e.currentTarget))}>
              <span>
                <span className={`problem-dot${waiver ? ' kept' : ''}`} />
                {whose && `${names[mark.entityId] ?? mark.entityId} · `}
                {problem ? t(`physics.rule.${problem.detail}`) : t('physics.reason.stale')}
              </span>
              <span className="hint">
                {t('physics.frames', { from: mark.startFrame, to: mark.endFrame })}
                {problem && ` · ${problemText(problem, names, t).found}`}
              </span>
              {waiver && (
                <span className="hint">
                  {t('physics.label.reason')} · {waiver.reason}
                </span>
              )}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
