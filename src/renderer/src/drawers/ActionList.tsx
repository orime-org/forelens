import { useState, type JSX } from 'react'
import type { IntentOperation } from '../../../shared/operations.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import type { Translate } from '../i18n.js'
import { durationOf, pacesOf, withDuration } from '../workspace/actions.js'

interface Props {
  bundle: SceneBundle
  entityId: string
  t: Translate
  onEdit(op: IntentOperation): void
  onPath(opId: string): void
  // Why the last change was not saved.
  refused: string | null
}

// What an action is, in the words of the timeline.
function actionName(o: IntentOperation, names: Record<string, string>, t: Translate): string {
  switch (o.op) {
    case 'go':
      return o.path ? t('action.go') : t('timeline.turn')
    case 'play_clip':
      return o.clip
    case 'reach':
      return t('timeline.reach', { limb: t(`timeline.limb.${o.limb}`), target: 'entityId' in o.target ? (names[o.target.entityId] ?? o.target.entityId) : o.target.position.join(', ') })
    case 'change_state':
      return o.state
    case 'attach':
      return t('action.attach', { to: names[o.to.entityId] ?? o.to.entityId })
    case 'move':
      return t('timeline.move')
  }
}

// The actions of one person or thing with their frames, and what each moves by: a pace, a speed or a usual length, or
// a duration written as it is (design 6.10.3).
export function ActionList({ bundle, entityId, t, onEdit, onPath, refused }: Props): JSX.Element {
  const seconds = (frames: number): string => (frames / bundle.fps).toFixed(1)
  const actions = (bundle.written.scene.tracks[entityId] ?? []).filter((o) => o.id !== undefined && bundle.spans[o.id])
  const all = new Map(Object.values(bundle.written.scene.tracks).flatMap((track) => track.flatMap((o) => (o.id === undefined ? [] : [[o.id, o] as const]))))
  const [typed, setTyped] = useState<Record<string, string>>({})
  const label = (id: string): string => {
    const o = all.get(id)
    return o ? `${bundle.names[o.entityId] ?? o.entityId} · ${actionName(o, bundle.names, t)}` : id
  }
  if (actions.length === 0) return <p className="hint">{t('action.none')}</p>
  return (
    <>
      {refused && <p className="status-error" data-testid="action-refused" title={refused}>{t('action.refused', { reason: refused })}</p>}
      <ul className="action-list">
        {[...actions]
          .sort((a, b) => bundle.spans[a.id!]!.startFrame - bundle.spans[b.id!]!.startFrame)
          .map((o) => {
            const id = o.id!
            const span = bundle.spans[id]!
            const fixed = durationOf(o)
            const on = o.op === 'move' ? undefined : (o.after ?? o.with)
            const commit = (): void => {
              const value = Number(typed[id])
              if (typed[id] !== undefined && value > 0) onEdit(withDuration(o, Math.max(1, Math.round(value * bundle.fps))))
              setTyped(({ [id]: _, ...rest }) => rest)
            }
            return (
              <li key={id} data-testid={`action-${id}`}>
                <span>
                  <b>{actionName(o, bundle.names, t)}</b>{' '}
                  <span className="hint">{t('action.span', { from: seconds(span.startFrame), to: seconds(span.endFrame), length: seconds(span.endFrame - span.startFrame) })}</span>
                </span>
                {on && o.op !== 'move' && <span className="hint">{t(o.after ? 'action.after' : 'action.with', { action: label(on.id) })}</span>}
                {fixed !== null && (
                  <span className="row-actions">
                    <select data-testid={`action-mode-${id}`} value={fixed === undefined ? 'worked' : 'fixed'} onChange={(e) => onEdit(withDuration(o, e.target.value === 'fixed' ? span.endFrame - span.startFrame : undefined))}>
                      <option value="worked">{o.op === 'go' ? t('action.bySpeed') : t('action.usual')}</option>
                      <option value="fixed">{t('action.fixed')}</option>
                    </select>
                    {fixed === undefined && o.op === 'go' && o.path && o.speed === undefined && (
                      <select data-testid={`action-pace-${id}`} aria-label={t('action.pace')} value={o.pace ?? pacesOf(bundle, entityId)[0]} onChange={(e) => onEdit({ ...o, pace: e.target.value })}>
                        {pacesOf(bundle, entityId).map((p) => (
                          <option key={p} value={p}>
                            {t(`pace.${p}`)}
                          </option>
                        ))}
                      </select>
                    )}
                    {fixed !== undefined && (
                      <input
                        type="number"
                        min="0.1"
                        step="0.1"
                        data-testid={`action-seconds-${id}`}
                        aria-label={t('action.fixed')}
                        value={typed[id] ?? seconds(fixed)}
                        onChange={(e) => setTyped({ ...typed, [id]: e.target.value })}
                        onBlur={commit}
                        onKeyDown={(e) => e.key === 'Enter' && commit()}
                      />
                    )}
                  </span>
                )}
                {o.op === 'go' && o.path && (
                  <button data-testid={`action-path-${id}`} onClick={() => onPath(id)}>
                    {t('action.editPath')}
                  </button>
                )}
              </li>
            )
          })}
      </ul>
    </>
  )
}
