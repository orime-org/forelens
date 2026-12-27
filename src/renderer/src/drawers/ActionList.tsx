import { useState, type JSX } from 'react'
import type { IntentOperation } from '../../../shared/operations.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { canWorkOut } from '../../../shared/timing.js'
import type { Translate } from '../i18n.js'
import { actionName, durationOf, paceName, pacesOf, speedInUse, withDuration, writtenActions } from '../workspace/actions.js'

interface Props {
  bundle: SceneBundle
  entityId: string
  t: Translate
  onEdit(op: IntentOperation): void
  onPath(opId: string): void
}

// The actions of one person or thing with their frames, and what each moves by: a pace or a speed, a usual length,
// or a duration written as it is (design 6.10.3). Each control has its own cell, way, pace, number and path, so the
// columns line up across rows.
export function ActionList({ bundle, entityId, t, onEdit, onPath }: Props): JSX.Element {
  const seconds = (frames: number): string => (frames / bundle.fps).toFixed(1)
  const all = writtenActions(bundle)
  const actions = (bundle.written.scene.tracks[entityId] ?? []).filter((o) => o.id !== undefined && bundle.spans[o.id])
  // What is being typed into a number field, by the field, until it is committed.
  const [typed, setTyped] = useState<Record<string, string>>({})
  const label = (id: string): string => {
    const o = all.get(id)
    return o ? `${bundle.names[o.entityId] ?? o.entityId} · ${actionName(o, bundle, t)}` : id
  }
  // `clear` is what emptying the field does, when it does anything; `unit` follows the field on the same line.
  const field = (
    key: string,
    shown: string,
    commit: (value: number) => void,
    name: string,
    unit: string,
    clear?: () => void,
    placeholder?: string,
  ): JSX.Element => {
    const done = (): void => {
      const value = Number(typed[key])
      if (typed[key]?.trim() === '' && shown !== '') clear?.()
      else if (typed[key] !== undefined && Number.isFinite(value) && value > 0) commit(value)
      setTyped(({ [key]: _, ...rest }) => rest)
    }
    return (
      <label className="unit-field">
        <input
          type="number"
          min="0.1"
          step="0.1"
          data-testid={key}
          aria-label={name}
          placeholder={placeholder}
          value={typed[key] ?? shown}
          onChange={(e) => setTyped({ ...typed, [key]: e.target.value })}
          onBlur={done}
          onKeyDown={(e) => e.key === 'Enter' && done()}
        />
        <span className="hint">{unit}</span>
      </label>
    )
  }
  if (actions.length === 0) return <p className="hint">{t('action.none')}</p>
  return (
    <ul className="action-list">
      {[...actions]
        .sort((a, b) => bundle.spans[a.id!]!.startFrame - bundle.spans[b.id!]!.startFrame)
        .map((o) => {
          const id = o.id!
          const span = bundle.spans[id]!
          const fixed = durationOf(o)
          const on = o.op === 'move' ? undefined : (o.after ?? o.with)
          const worked = canWorkOut(o, bundle.shapes)
          return (
            <li key={id} data-testid={`action-${id}`}>
              <span>
                <b>{actionName(o, bundle, t)}</b>{' '}
                <span className="hint">
                  {t('action.span', { from: seconds(span.startFrame), to: seconds(span.endFrame), length: seconds(span.endFrame - span.startFrame) })}
                </span>
              </span>
              {on && o.op !== 'move' && <span className="hint">{t(o.after ? 'action.after' : 'action.with', { action: label(on.id) })}</span>}
              {fixed !== null && (
                <span className="row-actions">
                  <span>
                    {worked && (
                      <select
                        data-testid={`action-mode-${id}`}
                        value={fixed === undefined ? 'worked' : 'fixed'}
                        onChange={(e) => onEdit(withDuration(o, e.target.value === 'fixed' ? span.endFrame - span.startFrame : undefined))}
                      >
                        <option value="worked">{o.op === 'go' ? t('action.bySpeed') : t('action.usual')}</option>
                        <option value="fixed">{t('action.fixed')}</option>
                      </select>
                    )}
                  </span>
                  <span>
                    {fixed === undefined && o.op === 'go' && o.path && (
                      <select
                        data-testid={`action-pace-${id}`}
                        aria-label={t('action.pace')}
                        value={o.speed === undefined ? (o.pace ?? pacesOf(bundle, entityId)[0]) : ''}
                        onChange={(e) => onEdit({ ...o, pace: e.target.value, speed: undefined })}
                      >
                        {o.speed !== undefined && <option value="">{t('action.speed', { speed: o.speed })}</option>}
                        {pacesOf(bundle, entityId).map((p) => (
                          <option key={p} value={p}>
                            {paceName(p, t)}
                          </option>
                        ))}
                      </select>
                    )}
                  </span>
                  <span>
                    {/* Empty, the field shows in grey the speed the pace or the turn moves at. */}
                    {fixed === undefined &&
                      o.op === 'go' &&
                      field(
                        `action-speed-${id}`,
                        o.speed === undefined ? '' : String(o.speed),
                        (speed) => onEdit({ ...o, speed, pace: undefined }),
                        o.path ? t('action.speedField') : t('action.turnSpeedField'),
                        o.path ? t('action.unit.speed') : t('action.unit.turnSpeed'),
                        () => onEdit({ ...o, speed: undefined }),
                        String(speedInUse({ ...o, speed: undefined }, bundle)),
                      )}
                    {fixed !== undefined &&
                      field(
                        `action-seconds-${id}`,
                        seconds(fixed),
                        (value) => onEdit(withDuration(o, Math.max(1, Math.round(value * bundle.fps)))),
                        t('action.fixed'),
                        t('action.unit.seconds'),
                      )}
                  </span>
                  <span>
                    {o.op === 'go' && o.path && (
                      <button data-testid={`action-path-${id}`} onClick={() => onPath(id)}>
                        {t('action.editPath')}
                      </button>
                    )}
                  </span>
                </span>
              )}
            </li>
          )
        })}
    </ul>
  )
}
