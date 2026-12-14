import { useState, type JSX } from 'react'
import type { ProjectSettings } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import { Dialog } from './Dialog.js'

interface Props {
  t: Translate
  settings: ProjectSettings
  onSave(settings: ProjectSettings): void
  onClose(): void
}

export function ProjectSettingsDialog({ t, settings, onSave, onClose }: Props): JSX.Element {
  const [draft, setDraft] = useState(settings)
  return (
    <Dialog
      title={t('projectSettings.title')}
      testId="project-settings"
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose}>{t('dialog.cancel')}</button>
          <button
            className="primary"
            data-testid="project-settings-save"
            onClick={() => {
              onSave(draft)
              onClose()
            }}
          >
            {t('dialog.save')}
          </button>
        </>
      }
    >
      <label className="field field-row">
        <input data-testid="direct-generation" type="checkbox" checked={draft.directGeneration} onChange={(e) => setDraft({ ...draft, directGeneration: e.target.checked })} />
        <span>
          <b>{t('projectSettings.directGeneration')}</b>
          <span className="hint">{t('projectSettings.directGeneration.hint')}</span>
        </span>
      </label>
      <label className="field">
        <h3>{t('projectSettings.trialAllowance')}</h3>
        <input data-testid="trial-allowance" type="number" min={0} step={0.5} value={draft.trialAllowanceUsd} onChange={(e) => setDraft({ ...draft, trialAllowanceUsd: Math.max(0, Number(e.target.value) || 0) })} />
        <span className="hint">{t('projectSettings.trialAllowance.hint')}</span>
      </label>
    </Dialog>
  )
}
