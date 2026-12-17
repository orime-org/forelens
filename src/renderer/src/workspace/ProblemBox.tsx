import { useState, type JSX } from 'react'
import { problemText } from '../../../shared/physics-text.js'
import type { PhysicsProblem } from '../../../shared/physics.js'
import type { PhysicsMark } from '../app/physics-marks.js'
import { messageOf } from '../bridge.js'
import { usePointedDialog, type Anchor } from '../dialogs/pointed-dialog.js'
import type { Translate } from '../i18n.js'

interface Props {
  mark: PhysicsMark
  // What was clicked to open it; the box opens beside it and leaves it in sight.
  anchor: Anchor
  names: Record<string, string>
  t: Translate
  onReason(problem: PhysicsProblem, reason: string): Promise<void>
  onRemoveReason(waiverId: string): Promise<void>
  // The problem on show, or null for a reason no longer needed.
  onAnnotate(problem: PhysicsProblem | null): void
  onShow(problem: PhysicsProblem): void
  onClose(): void
}

// What the physics check says about a place on the timeline: what was found, how to put it right, and the story reason
// that keeps it. Problems that meet on the same frames are turned through one by one.
export function ProblemBox({ mark, anchor, names, t, onReason, onRemoveReason, onAnnotate, onShow, onClose }: Props): JSX.Element {
  const { box, style } = usePointedDialog(anchor)
  const [at, setAt] = useState(0)
  // What is written for each problem on its page, kept while the user turns through them.
  const [reasons, setReasons] = useState<Record<number, string>>({})
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const problem = mark.problems[at]
  const waiver = problem?.waiver ?? mark.stale
  const words = problem && problemText(problem, names, t)
  const { startFrame, endFrame } = problem ?? mark
  // The box stays open when saving fails, so what the user wrote is not lost.
  const reason = reasons[at] ?? ''
  // Every page with a reason written, saved one after another; what is saved leaves the list, so a failure keeps the
  // rest for another try.
  const written = Object.entries(reasons).flatMap(([i, r]) => (r.trim() && mark.problems[+i] && !mark.problems[+i]!.waiver ? [[+i, r.trim()] as const] : []))
  const keep = async (): Promise<void> => {
    for (const [i, r] of written) {
      await onReason(mark.problems[i]!, r)
      setReasons(({ [i]: _, ...rest }) => rest)
    }
  }
  const save = (run: () => Promise<void>): void => {
    setSaving(true)
    void run().then(onClose, (error: unknown) => {
      setSaving(false)
      setFailed(messageOf(error))
    })
  }
  const facts: [string, string][] = [
    [t('physics.label.where'), t('physics.frames', { from: startFrame, to: endFrame })],
    ...(words ? ([[t('physics.label.found'), words.found], [t('physics.label.limit'), words.limit], [t('physics.label.fix'), words.fix]] as [string, string][]) : []),
    ...(waiver ? ([[t('physics.label.reason'), waiver.reason]] as [string, string][]) : []),
  ]
  return (
    <dialog
      ref={box}
      className="annotation-box problem-box"
      style={style}
      data-testid="problem-box"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onPointerDown={(e) => {
        // A click beside the box closes it, unless a reason is being written.
        const b = box.current!.getBoundingClientRect()
        const beside = e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom
        if (beside && !Object.values(reasons).some((r) => r.trim())) onClose()
      }}
    >
      <h3 className="problem-title">
        <span className={`problem-dot${waiver ? ' kept' : ''}`} />
        {names[mark.entityId] ?? mark.entityId} · {words ? words.rule : t('physics.reason.stale')}
        {mark.problems.length > 1 && (
          <button
            className="problem-next"
            data-testid="problem-next"
            onClick={() => {
              const next = (at + 1) % mark.problems.length
              setAt(next)
              onShow(mark.problems[next]!)
              setFailed(null)
            }}
          >
            {at + 1}/{mark.problems.length} ›
          </button>
        )}
      </h3>
      <dl className="problem-facts">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {problem && !waiver && (
        <label className="problem-reason">
          <span className="hint">{t('physics.reason.hint')}</span>
          <textarea data-testid="problem-reason" value={reason} placeholder={t('physics.reason.placeholder')} onChange={(e) => setReasons({ ...reasons, [at]: e.target.value })} />
        </label>
      )}
      {failed && <p className="status-error">{t('physics.reason.failed', { reason: failed })}</p>}
      <div className="annotation-actions">
        <button data-testid="problem-annotate" onClick={() => onAnnotate(problem ?? null)}>
          {t('annotation.toggle')}
        </button>
        <span className="sp" />
        <button data-testid="problem-close" onClick={onClose}>
          {t('dialog.close')}
        </button>
        {waiver ? (
          <button data-testid="problem-remove-reason" disabled={saving} onClick={() => save(() => onRemoveReason(waiver.id))}>
            {t('physics.reason.remove')}
          </button>
        ) : (
          <button className="primary" data-testid="problem-keep" disabled={saving || written.length === 0} onClick={() => save(keep)}>
            {t('physics.reason.save')}
          </button>
        )}
      </div>
    </dialog>
  )
}
