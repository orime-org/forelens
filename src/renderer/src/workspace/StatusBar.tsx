import type { JSX } from 'react'
import type { Generation } from '../../../shared/workspace/records.js'
import type { Look } from '../app/workspace.js'
import type { Translate } from '../i18n.js'

interface Props {
  t: Translate
  // Why the last change to an action was not saved.
  refused: string | null
  onClose(): void
  look: Look
  job: { version: number; verifying: boolean } | null
  versions: number
  stale: Generation | null
  // Null while no scene is open.
  onGenerate: (() => void) | null
}

// What stands over the picture: how its finished video is coming on, or what was refused.
export function StatusBar({ t, refused, onClose, look, job, versions, stale, onGenerate }: Props): JSX.Element | null {
  // A change to an action that was not saved says why on the picture, wherever it was made.
  if (refused)
    return (
      <div className="genbar refused" data-testid="action-refused">
        <span>
          <span className="problem-dot" />
          {t('action.refused', { reason: refused })}
        </span>
        <button onClick={onClose}>{t('dialog.close')}</button>
      </div>
    )
  if (look !== 'final' || !onGenerate) return null
  if (job)
    return (
      <div className="genbar" data-testid="genbar">
        <span className="shimmer">{t(job.verifying ? 'generation.status.verifying' : 'generation.status.generating', { version: job.version })}</span>
      </div>
    )
  if (versions === 0)
    return (
      <div className="genbar" data-testid="genbar">
        <span>{t('generation.notYet')}</span>
        <button data-testid="generate-scene" onClick={onGenerate}>
          {t('generation.generateScene')}
        </button>
      </div>
    )
  if (stale && stale.staleReason)
    return (
      <div className="genbar" data-testid="genbar">
        <span>{t('generation.staleLine', { reason: t(`generation.stale.${stale.staleReason}`) })}</span>
        <button onClick={onGenerate}>{t('generation.regenerate')}</button>
      </div>
    )
  return null
}
