import { useEffect, useRef, useState, type JSX } from 'react'
import { bridge, messageOf } from '../bridge.js'
import { LANGUAGE_NAMES, LOCALES, type Locale, type Translate } from '../i18n.js'
import type { AppSettings } from '../bridge.js'
import { Dialog } from './Dialog.js'

interface Props {
  t: Translate
  locale: Locale
  settings: AppSettings
  // The first time the app opens: "Before you start", with a way to look at the sample first.
  firstRun: boolean
  onChange(next: AppSettings): void
  onClose(): void
  onFinish(next: AppSettings, openSample: boolean): void
}

const WORKERS = ['claude', 'chatgpt', 'apiKey'] as const
type Worker = (typeof WORKERS)[number]
const PROGRAM = { claude: 'claude', chatgpt: 'codex' } as const
type Member = keyof typeof PROGRAM
type ProgramStatus = Awaited<ReturnType<typeof bridge.agentStatus>>

// Who does the work, picked by the user. A membership works through its maker's own program, which its card installs and
// signs in to; the agent that comes with ForeLens is always there.
export function WorkerCards({ t, worker, onPick }: { t: Translate; worker: AppSettings['worker']; onPick(w: Worker): void }): JSX.Element {
  return (
    <div className="choice-cards">
      {WORKERS.map((w) => (w === 'apiKey' ? <WorkerCard key={w} t={t} worker={w} on={worker === w} state={t('setup.state.builtin')} usable onPick={onPick} /> : <MemberCard key={w} t={t} worker={w} on={worker === w} onPick={onPick} />))}
    </div>
  )
}

function WorkerCard({ t, worker: w, on, state, usable, onPick }: { t: Translate; worker: Worker; on: boolean; state: string; usable: boolean; onPick(w: Worker): void }): JSX.Element {
  return (
    <button data-testid={`worker-${w}`} className={`choice-card${on ? ' on' : ''}`} disabled={!usable} onClick={() => onPick(w)}>
      <b>{t(`setup.worker.${w}`)}</b>
      <span className="hint">{t(`setup.worker.${w}.hint`)}</span>
      <span className="hint" data-testid={`worker-state-${w}`}>{state}</span>
    </button>
  )
}

function MemberCard({ t, worker: w, on, onPick }: { t: Translate; worker: Member; on: boolean; onPick(w: Worker): void }): JSX.Element {
  const [status, setStatus] = useState<ProgramStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const alive = useRef(true)
  const refresh = async (): Promise<ProgramStatus> => {
    const next = await bridge.agentStatus(PROGRAM[w])
    if (alive.current) setStatus(next)
    return next
  }
  const prepare = async (step: 'install' | 'login'): Promise<void> => {
    setError(null)
    setStatus((s) => s && { ...s, busy: step })
    const why = await bridge.prepareProgram(PROGRAM[w], step).then(() => null, messageOf)
    if (alive.current) setError(why)
    await refresh()
  }
  useEffect(() => {
    alive.current = true
    // An installation started before this dialog was closed goes on, and the card waits for it again.
    void refresh().then((s) => (s.busy && alive.current ? prepare(s.busy) : undefined))
    return () => {
      alive.current = false
    }
  }, [])
  const usable = status?.installed === true && status.loggedIn
  const step = status && !usable ? (status.installed ? 'login' : 'install') : null
  const state = !status ? t('setup.state.checking') : status.busy ? t(`setup.state.busy.${status.busy}`) : usable ? t('setup.state.ready') : t(`setup.state.${status.installed ? 'notLoggedIn' : 'notInstalled'}.${w}`)
  return (
    <>
      <div className="choice-slot">
        <WorkerCard t={t} worker={w} on={on} state={state} usable={usable} onPick={onPick} />
        {step && (
          <button data-testid={`worker-${step}-${w}`} disabled={status?.busy !== null} onClick={() => void prepare(step)}>
            {t(`setup.${step}`)}
          </button>
        )}
      </div>
      {error && <span className="hint error choice-error" data-testid={`worker-error-${w}`}>{t('setup.prepareFailed', { name: t(`setup.worker.${w}`), reason: error })}</span>}
    </>
  )
}

// The gateway models the agent that comes with ForeLens can think with.
function AgentModel({ t, model, onPick }: { t: Translate; model: string; onPick(id: string): void }): JSX.Element {
  const [models, setModels] = useState<{ id: string; name: string }[]>([])
  useEffect(() => {
    bridge.agentModels().then(setModels, (error: unknown) => console.error('the gateway models could not be read:', error))
  }, [])
  return (
    <label className="field">
      <h3>{t('setup.agentModel')}</h3>
      <select data-testid="agent-model" value={model} onChange={(e) => onPick(e.target.value)}>
        {!models.some((m) => m.id === model) && <option value={model}>{model}</option>}
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
    </label>
  )
}

export function SettingsDialog({ t, locale, settings, firstRun, onChange, onClose, onFinish }: Props): JSX.Element {
  const [worker, setWorker] = useState(settings.worker)
  const [agentModel, setAgentModel] = useState(settings.agentModel)
  const [projectsDir, setProjectsDir] = useState(settings.projectsDir)
  // What Save keeps; Cancel drops it. Language and appearance apply at once and are saved on their own.
  // A new gateway key typed here; the saved one stays encrypted in the main process and is never shown.
  const [key, setKey] = useState('')
  const [keySaved, setKeySaved] = useState(false)
  useEffect(() => {
    void bridge.hasGatewayKey().then(setKeySaved)
  }, [])
  const saveKey = (): void => {
    if (key.trim()) void bridge.setGatewayKey(key.trim())
  }
  const next = { ...settings, worker, agentModel, projectsDir }
  const finish = (sample: boolean): void => {
    saveKey()
    onFinish(next, sample)
  }
  const footer = firstRun ? (
    <>
      <button data-testid="setup-sample" onClick={() => finish(true)}>
        {t('setup.sample')}
      </button>
      <button className="primary" data-testid="setup-start" onClick={() => finish(false)}>
        {t('setup.start')}
      </button>
    </>
  ) : (
    <>
      <button data-testid="settings-cancel" onClick={onClose}>{t('dialog.cancel')}</button>
      <button
        className="primary"
        data-testid="settings-save"
        onClick={() => {
          saveKey()
          onChange(next)
          onClose()
        }}
      >
        {t('dialog.save')}
      </button>
    </>
  )
  return (
    <Dialog title={firstRun ? t('setup.title') : t('settings.title')} testId="settings-panel" className="settings-dialog" onClose={firstRun ? undefined : onClose} footer={footer}>
      <section className="field">
        <h3>{t('setup.worker')}</h3>
        <WorkerCards t={t} worker={worker} onPick={setWorker} />
      </section>
      {worker === 'apiKey' && <AgentModel t={t} model={agentModel} onPick={setAgentModel} />}
      <label className="field">
        <h3>{t('setup.gatewayKey')}</h3>
        <input data-testid="gateway-key" type="password" value={key} placeholder={keySaved ? t('newProject.gatewayKey.saved') : ''} onChange={(e) => setKey(e.target.value)} />
        <span className="hint">{t('setup.gatewayKey.hint')}</span>
      </label>
      <section className="field">
        <h3>{t('setup.projectsDir')}</h3>
        <div className="row-actions">
          <code className="path" data-testid="projects-dir" title={projectsDir ?? ''}>
            {projectsDir}
          </code>
          <button data-testid="projects-dir-change" onClick={() => void bridge.pickProjectsDir().then((dir) => dir && setProjectsDir(dir))}>
            {t('setup.projectsDir.change')}
          </button>
        </div>
      </section>
      <label className="field">
        <h3>{t('settings.language')}</h3>
        <select data-testid="language-select" value={settings.language ?? locale} onChange={(e) => onChange({ ...settings, language: e.target.value as Locale })}>
          {LOCALES.map((l) => (
            <option key={l} value={l}>
              {LANGUAGE_NAMES[l]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <h3>{t('settings.appearance')}</h3>
        <select data-testid="theme-select" value={settings.theme} onChange={(e) => onChange({ ...settings, theme: e.target.value as AppSettings['theme'] })}>
          <option value="system">{t('theme.system')}</option>
          <option value="light">{t('theme.light')}</option>
          <option value="dark">{t('theme.dark')}</option>
        </select>
      </label>
    </Dialog>
  )
}
