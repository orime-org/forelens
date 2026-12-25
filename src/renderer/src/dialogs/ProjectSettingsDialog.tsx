import { useEffect, useState, type JSX } from 'react'
import { DEFAULT_SPEEDS, PRESET_GRAVITY, presetOf, WorldSchema, type Speeds, type World, type WorldPreset } from '../../../shared/world.js'
import { fileName } from '../app/folder.js'
import { bridge, messageOf, type AppSettings } from '../bridge.js'
import { SpendingSection } from './SpendingSection.js'
import { WorkerPicker } from './WorkerPicker.js'
import type { Translate } from '../i18n.js'
import { Dialog } from './Dialog.js'

interface Props {
  t: Translate
  // The project's folder, picked when it was created; the sample has none.
  root: string | null
  // What the user calls the project.
  name: string
  locale: string
  // An agent's name on screen.
  nameOf(agentId: string): string
  world: World
  // Who does the project's work; switching keeps the conversation, which the new program is given to start from.
  worker: AppSettings['worker']
  // `askEvery`: after how many more US dollars of generating the user is asked again; null for never.
  onSave(world: World, worker: AppSettings['worker'], name: string, askEvery: number | null): Promise<void>
  onClose(): void
}

const PRESETS: WorldPreset[] = [...(Object.keys(PRESET_GRAVITY) as (keyof typeof PRESET_GRAVITY)[]), 'custom']
// The numbers that decide what counts as a problem, with the step each is changed by.
const LIMITS = [
  ['maxSpeed', 'projectSettings.maxSpeed', 0.5],
  ['maxAcceleration', 'projectSettings.maxAcceleration', 0.5],
  ['maxTurnSpeed', 'projectSettings.maxTurnSpeed', 10],
  ['reach', 'projectSettings.reach', 0.1],
  ['minStateChangeSeconds', 'projectSettings.minStateChange', 0.1],
  ['tolerance', 'projectSettings.tolerance', 0.01],
] as const
type Limit = (typeof LIMITS)[number][0] | 'gravity'

// The default speeds, each by its place in the world's `speeds`: a pace as `paces.<mover>.<pace>`, the rest by name.
const MOVERS = Object.keys(DEFAULT_SPEEDS.paces) as (keyof Speeds['paces'])[]
const SPEED_KEYS = [...MOVERS.flatMap((m) => Object.keys(DEFAULT_SPEEDS.paces[m]).map((p) => `paces.${m}.${p}`)), 'turnSpeed', 'swingSpeed', 'startSeconds', 'stopSeconds']
// Shown by who moves, slowest first, then the turning, starting and stopping settings.
const SPEED_GROUPS: { mover: keyof Speeds['paces'] | null; keys: string[] }[] = [
  ...MOVERS.map((m) => ({ mover: m, keys: Object.entries(DEFAULT_SPEEDS.paces[m]).sort(([, a], [, b]) => a - b).map(([p]) => `paces.${m}.${p}`) })),
  { mover: null, keys: ['turnSpeed', 'swingSpeed', 'startSeconds', 'stopSeconds'] },
]
const speedOf = (speeds: Speeds, key: string): number => {
  const [head, mover, pace] = key.split('.')
  return head === 'paces' ? (speeds.paces[mover as keyof Speeds['paces']] as Record<string, number>)[pace!]! : speeds[key as Exclude<keyof Speeds, 'paces'>]
}
const speedsFrom = (typed: Record<string, string>): Speeds => {
  const number = (key: string): number => (typed[key]!.trim() === '' ? NaN : Number(typed[key]))
  return {
    paces: Object.fromEntries(MOVERS.map((m) => [m, Object.fromEntries(Object.keys(DEFAULT_SPEEDS.paces[m]).map((p) => [p, number(`paces.${m}.${p}`)]))])) as Speeds['paces'],
    turnSpeed: number('turnSpeed'),
    swingSpeed: number('swingSpeed'),
    startSeconds: number('startSeconds'),
    stopSeconds: number('stopSeconds'),
  }
}

export function ProjectSettingsDialog({ t, locale, root, name: initialName, nameOf, world, worker: initialWorker, onSave, onClose }: Props): JSX.Element {
  const [name, setName] = useState(initialName)
  const [worker, setWorker] = useState(initialWorker)
  // Kept as typed, so a number can be cleared and written again; saved only when every one is valid.
  const [typed, setTyped] = useState(() => Object.fromEntries((['gravity', ...LIMITS.map(([k]) => k)] as Limit[]).map((k) => [k, String(world[k])])) as Record<Limit, string>)
  const [typedSpeeds, setTypedSpeeds] = useState(() => Object.fromEntries(SPEED_KEYS.map((k) => [k, String(speedOf(world.speeds, k))])))
  const [custom, setCustom] = useState(presetOf(world.gravity) === 'custom')
  const [askEvery, setAskEvery] = useState<string | null>(null)
  useEffect(() => {
    if (root) void bridge.loadAskEvery(root).then((usd) => setAskEvery(usd === null ? '' : String(usd)))
  }, [root])
  const askInvalid = askEvery !== null && askEvery !== '' && !(Number(askEvery) >= 0)
  const [folderProblem, setFolderProblem] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const values = { ...(Object.fromEntries(Object.entries(typed).map(([k, v]) => [k, v.trim() === '' ? NaN : Number(v)])) as Record<Limit, number>), speeds: speedsFrom(typedSpeeds) }
  const parsed = WorldSchema.safeParse(values)
  const invalid = (key: Limit): boolean => !WorldSchema.shape[key].safeParse(values[key]).success
  const speedInvalid = (key: string): boolean => !(speedOf(values.speeds, key) > 0)
  // A pace by its name alone, under its mover's heading; the other settings by what they set.
  const speedLabel = (key: string): string => {
    const [head, mover, pace] = key.split('.')
    if (head !== 'paces') return t(`projectSettings.${key}`)
    return mover === 'object' ? t('projectSettings.objectPace') : t(`pace.${pace}`)
  }
  const preset = custom ? 'custom' : presetOf(values.gravity)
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
            disabled={!parsed.success || askInvalid || (root !== null && askEvery === null)}
            // The dialog stays open when saving fails, so nothing typed is lost.
            onClick={() => parsed.success && void onSave(parsed.data, worker, name, askEvery ? Number(askEvery) : null).then(onClose, (error: unknown) => setFailed(messageOf(error)))}
          >
            {t('dialog.save')}
          </button>
        </>
      }
    >
      {root && (
        <label className="field">
          <h3>{t('project.name')}</h3>
          <input data-testid="project-name" value={name} placeholder={fileName(root)} onChange={(e) => setName(e.target.value)} />
          <span className="hint">{t('project.name.hint')}</span>
        </label>
      )}
      {root && (
        <section className="field">
          <h3>{t('newProject.folder')}</h3>
          <div className="row-actions">
            <code className="path" data-testid="project-dir" title={root}>
              {root}
            </code>
            <button data-testid="project-dir-open" onClick={() => void bridge.openLink('.').then(setFolderProblem)}>
              {t('projectSettings.folder.open')}
            </button>
          </div>
          {folderProblem && <span className="hint error">{t(folderProblem)}</span>}
        </section>
      )}
      <section className="field">
        <h3>{t('setup.worker')}</h3>
        <WorkerPicker t={t} worker={worker} onPick={setWorker} />
      </section>
      {root && <SpendingSection t={t} locale={locale} root={root} nameOf={nameOf} />}
      {root && (
        <label className="field">
          <h3>{t('projectSettings.askEvery')}</h3>
          <input data-testid="ask-every" type="number" min={0} step={5} value={askEvery ?? ''} aria-invalid={askInvalid} onChange={(e) => setAskEvery(e.target.value)} />
          <span className="hint">{t('projectSettings.askEvery.hint')}</span>
        </label>
      )}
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
          aria-invalid={invalid('gravity')}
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
              <input data-testid={`world-${key}`} type="number" step={step} value={typed[key]} aria-invalid={invalid(key)} onChange={(e) => setTyped({ ...typed, [key]: e.target.value })} />
            </label>
          ))}
        </div>
      </details>
      <details className="field" data-testid="world-speeds">
        <summary>{t('projectSettings.speeds')}</summary>
        <span className="hint">{t('projectSettings.speeds.hint')}</span>
        {SPEED_GROUPS.map(({ mover, keys }) => (
          <div className="speed-group" key={mover ?? 'other'}>
            <h3>{mover ? t('projectSettings.moverSpeeds', { mover: t(`projectSettings.mover.${mover}`) }) : t('projectSettings.otherSpeeds')}</h3>
            <div className="field-grid">
              {keys.map((key) => (
                <label className="field" key={key}>
                  <span>{speedLabel(key)}</span>
                  <input data-testid={`speed-${key}`} type="number" step={key.startsWith('paces.') ? 0.05 : key.endsWith('Seconds') ? 0.1 : 1} value={typedSpeeds[key]} aria-invalid={speedInvalid(key)} onChange={(e) => setTypedSpeeds({ ...typedSpeeds, [key]: e.target.value })} />
                </label>
              ))}
            </div>
          </div>
        ))}
      </details>
      {failed && <p className="status-error">{t('projectSettings.saveFailed', { reason: failed })}</p>}
    </Dialog>
  )
}
