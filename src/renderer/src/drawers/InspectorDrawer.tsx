import type { JSX } from 'react'
import { X } from 'lucide-react'
import { sceneLabel, type Translate } from '../i18n.js'
import { nameOf, type Workspace, type WorkspaceAction } from '../app/workspace.js'
import { sceneBundle } from '../app/media.js'
import { problemText } from '../../../shared/physics-text.js'
import type { Checked } from '../app/physics.js'
import { physicsEntries, type PhysicsMark } from '../app/physics-marks.js'
import { anchorOf, type Anchor } from '../dialogs/pointed-dialog.js'
import type { IntentOperation } from '../../../shared/operations.js'
import { ActionList } from './ActionList.js'

interface Props {
  ws: Workspace
  dispatch(action: WorkspaceAction): void
  sceneId: string
  t: Translate
  onClose(): void
  // The physics check of this scene, not there until the first answer comes; one person's or thing's when asked for.
  physics: Checked | undefined
  inspected: string | null
  onInspect(entityId: string | null): void
  onProblem(mark: PhysicsMark, at: Anchor): void
  onEditAction(op: IntentOperation): void
}

// What one person or thing of the scene does, to be changed, and the movements that cannot be; opened from the timeline.
export function InspectorDrawer({ ws, dispatch, sceneId, t, onClose, physics, inspected, onInspect, onProblem, onEditAction }: Props): JSX.Element {
  const index = ws.scenes.findIndex((s) => s.id === sceneId)
  const bundle = sceneBundle(ws, sceneId)
  const found = (physics && 'report' in physics ? physicsEntries(physics.report) : []).filter(({ mark }) => !inspected || mark.entityId === inspected)
  return (
    <aside className="drawer" data-testid="inspector-drawer">
      <div className="drawer-head">
        <h3>{sceneLabel(t, index, ws.scenes[index]!.title)}</h3>
        <button className="icon-button" data-testid="inspector-close" title={t('dialog.close')} onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="drawer-body">
        <section data-testid="inspector-physics">
          <h4>{inspected ? t('physics.headingOne', { name: nameOf(ws, inspected) }) : t('physics.heading')}</h4>
          {physics && 'failed' in physics && <p className="status-error">{t('physics.failed', { reason: physics.failed })}</p>}
          {physics && 'report' in physics && found.length === 0 && <p className="hint">{t('physics.none')}</p>}
          <ul className="problem-list">
            {found.map(({ mark, problem }) => (
              <li key={problem ? `${problem.entityId}-${problem.detail}-${problem.otherId ?? ''}-${problem.startFrame}` : mark.stale!.id}>
                <button data-testid="problem-item" onClick={(e) => onProblem(mark, anchorOf(e.currentTarget))}>
                  <span>
                    <span className={`problem-dot${!problem || problem.waiver ? ' kept' : ''}`} />
                    {inspected ? '' : `${nameOf(ws, mark.entityId)} · `}
                    {problem ? t(`physics.rule.${problem.detail}`) : t('physics.reason.stale')}
                  </span>
                  <span className="hint">
                    {t('physics.frames', { from: mark.startFrame, to: mark.endFrame })}
                    {problem && ` · ${problemText(problem, bundle!.names, t).found}`}
                  </span>
                  {(problem?.waiver ?? mark.stale) && (
                    <span className="hint">
                      {t('physics.label.reason')} · {(problem?.waiver ?? mark.stale)!.reason}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          {inspected && (
            <button data-testid="physics-all" onClick={() => onInspect(null)}>
              {t('physics.showAll')}
            </button>
          )}
        </section>
        {inspected && bundle && (
          <section data-testid="inspector-actions">
            <h4>{t('action.heading', { name: nameOf(ws, inspected) })}</h4>
            <ActionList
              bundle={bundle}
              entityId={inspected}
              t={t}
              onEdit={onEditAction}
              onPath={(opId) => dispatch({ type: 'setUi', ui: { pathOpId: opId, look: 'preview', preview: { kind: 'free' } } })}
            />
          </section>
        )}
      </div>
    </aside>
  )
}
