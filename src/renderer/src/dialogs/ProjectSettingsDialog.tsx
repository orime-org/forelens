import { useState, type JSX } from 'react'
import { PRESET_GRAVITY, presetOf, WorldSchema, type World, type WorldPreset } from '../../../shared/world.js'
import type { ProjectSettings } from '../../../shared/workspace/records.js'
import { messageOf } from '../bridge.js'
import type { Translate } from '../i18n.js'
import { Dialog } from './Dialog.js'

interface Props {
  t: Translate
  settings: ProjectSettings
  world: World
  onSave(settings: ProjectSettings, world: World): Promise<void>
  onClose(): void
}

const PRESETS: WorldPreset[] = [...(Object.keys(PRESET_GRAVITY) as (keyof typeof PRESET_GRAVITY)[]), 'custom']
// The numbers that decide what counts as a problem, with the step each is changed by.
const LIMITS = [
  ['maxSpeed', 'projectSettings.maxSpeed', 0.5],
  ['maxAcceleration', 'projectSettings.maxAcceleration', 0.5],
  ['reach', 'projectSettings.reach', 0.1],
  ['minStateChangeSeconds', 'projectSettings.minStateChange', 0.1],
  ['tolerance', 'projectSettings.tolerance', 0.01],
] as const

export function ProjectSettingsDialog({ t, settings, world, onSave, onClose }: Props): JSX.Element {
  const [draft, setDraft] = useState(settings)
  // Kept as typed, so a number can be cleared and written again; saved only when every one is valid.
  const [typed, setTyped] = useState(() => Object.fromEntries(Object.entries(world).map(([k, v]) => [k, String(v)])) as Record<keyof World, string>)
  const [custom, setCustom] = useState(presetOf(world.gravity) === 'custom')
  const [failed, setFailed] = useState<string | null>(null)
  const parsed = WorldSchema.safeParse(Object.fromEntries(Object.entries(typed).map(([k, v]) => [k, v.trim() === '' ? NaN : Number(v)])))
  const preset = custom || typed.gravity.trim() === '' ? 'custom' : presetOf(Number(typed.gravity))
  const number = (key: keyof World, step: number): JSX.Element => (
    <input data-testid={`world-${key}`} type="number" step={step} value={typed[key]} aria-invalid={!WorldSchema.shape[key].safeParse(typed[key].trim() === '' ? NaN : Number(typed[key])).success} onChange={(e) => setTyped({ ...typed, [key]: e.target.value })} />
  )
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
            disabled={!parsed.success}
            // The dialog stays open when saving fails, so nothing typed is lost.
            onClick={() => parsed.success && void onSave(draft, parsed.data).then(onClose, (error: unknown) => setFailed(messageOf(error)))}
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
      <label className="field">
        <h3>{t('projectSettings.world')}</h3>
        <select
          data-testid="world-preset"
          value={preset}
          onChange={(e) => {
            const next = e.target.value as WorldPreset
            setCustom(next === 'custom')
            if (next !== 'custom') setTyped({ ...typed, gravity: String(PRESET_GRAVITY[next]) })
          }}
        >
          {PRESETS.map((p) => (
            <option key={p} value={p}>
              {t(`projectSettings.world.${p}`)}
            </option>
          ))}
        </select>
        <span className="hint">{t(`projectSettings.world.${preset}.hint`)}</span>
      </label>
      <label className="field">
        <h3>{t('projectSettings.gravity')}</h3>
        <input
          data-testid="world-gravity"
          type="number"
          step={0.1}
          value={typed.gravity}
          aria-invalid={typed.gravity.trim() === ''}
          onChange={(e) => {
            setCustom(false)
            setTyped({ ...typed, gravity: e.target.value })
          }}
        />
        <span className="hint">{t('projectSettings.gravity.hint')}</span>
      </label>
      <details className="field" data-testid="world-limits">
        <summary>{t('projectSettings.limits')}</summary>
        <div className="field-grid">
          {LIMITS.map(([key, label, step]) => (
            <label className="field" key={key}>
              <h3>{t(label)}</h3>
              {number(key, step)}
            </label>
          ))}
        </div>
      </details>
      {failed && <p className="status-error">{t('projectSettings.saveFailed', { reason: failed })}</p>}
    </Dialog>
  )
}
