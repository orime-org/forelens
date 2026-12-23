import { useEffect, useRef, useState, type JSX } from 'react'
import { bridge, messageOf } from '../bridge.js'
import { LANGUAGE_NAMES, LOCALES, type Locale, type Translate } from '../i18n.js'
import type { AppSettings } from '../bridge.js'
import { programOf, type AgentStatus, type ListedAgent } from '../../../shared/agents.js'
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

interface Card {
  id: string
  name: string
  hint: string
  // Said on the card of an agent nobody has tried with ForeLens, unless it stands among others like it.
  untried: boolean
}

// Which of the user's agents does the work. Claude Code, Codex, the agents tried with ForeLens, those already on this
// computer and the chosen one come first; the rest of the registry is folded away under More.
export function WorkerCards({ t, worker, onPick }: { t: Translate; worker: AppSettings['worker']; onPick(w: string): void }): JSX.Element {
  const [agents, setAgents] = useState<ListedAgent[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The agent chosen when the list was opened stays where it is while another is picked.
  const chosen = useRef(worker)
  chosen.current ??= worker
  useEffect(() => {
    bridge.listAgents().then(setAgents, (e: unknown) => setError(messageOf(e)))
  }, [])
  const cards: Card[] = [
    { id: 'claude', name: 'Claude Code', hint: t('setup.worker.claude.hint'), untried: false },
    { id: 'chatgpt', name: 'Codex', hint: t('setup.worker.chatgpt.hint'), untried: false },
  ]
  const first = (a: ListedAgent): boolean => a.tried || a.found || a.id === chosen.current
  const card = (a: ListedAgent): Card => ({ id: a.id, name: a.name, hint: a.description, untried: !a.tried && first(a) })
  const show = (c: Card): JSX.Element => <AgentCard key={c.id} t={t} card={c} on={worker === c.id} onPick={onPick} />
  const rest = (agents ?? []).filter((a) => !first(a))
  return (
    <>
      <div className="choice-cards">{[...cards, ...(agents ?? []).filter(first).sort((a, b) => Number(b.tried) - Number(a.tried)).map(card)].map(show)}</div>
      <span className="hint">{t('setup.worker.hint')}</span>
      {error && <span className="hint error" data-testid="agents-error">{t('setup.agentsFailed', { reason: error })}</span>}
      {rest.length > 0 && (
        <details className="more-agents">
          <summary data-testid="agents-more">{t('setup.moreAgents', { count: rest.length })}</summary>
          <span className="hint">{t('setup.moreAgents.hint')}</span>
          <div className="choice-cards">{rest.map(card).map(show)}</div>
        </details>
      )}
    </>
  )
}

function AgentCard({ t, card: { id, name, hint, untried }, on, onPick }: { t: Translate; card: Card; on: boolean; onPick(w: string): void }): JSX.Element {
  const program = programOf(id)
  const [status, setStatus] = useState<AgentStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const alive = useRef(true)
  const refresh = async (): Promise<AgentStatus | null> => {
    const next = await bridge.agentStatus(program).catch((e: unknown) => {
      if (alive.current) setError(messageOf(e))
      return null
    })
    if (alive.current && next) setStatus(next)
    return next
  }
  const prepare = async (step: 'install' | 'login', method?: string): Promise<void> => {
    setError(null)
    setStatus((s) => s && { ...s, busy: step })
    const why = await bridge.prepareProgram(program, step, method).then(() => null, messageOf)
    if (alive.current && why) setError(why)
    // An agent the user has just installed or signed in to is the one they want.
    if ((await refresh())?.loggedIn && !why && alive.current) onPick(id)
  }
  useEffect(() => {
    alive.current = true
    // An installation started before this dialog was closed goes on, and the card waits for it again.
    void refresh().then((s) => (s?.busy && alive.current ? prepare(s.busy) : undefined))
    return () => {
      alive.current = false
    }
  }, [])
  const busy = status?.busy ?? null
  const usable = status?.installed === true && status.loggedIn
  useEffect(() => {
    // How far the download is.
    if (busy !== 'install' || id === 'claude' || id === 'chatgpt') return
    const timer = setInterval(() => void refresh(), 1000)
    return () => clearInterval(timer)
  }, [busy])
  useEffect(() => {
    // Coming back from a terminal or a browser, where the user may have signed in.
    if (usable || busy || !status?.installed) return
    const look = (): void => void refresh()
    window.addEventListener('focus', look)
    return () => window.removeEventListener('focus', look)
  }, [usable, busy, status?.installed])
  const state = !status
    ? t(error ? 'setup.state.unknown' : 'setup.state.checking')
    : busy === 'install'
      ? status.percent === null
        ? t('setup.state.busy.install')
        : t('setup.state.busy.download', { percent: status.percent })
      : busy === 'login'
        ? t('setup.state.busy.login')
        : usable
          ? t('setup.state.ready')
          : t(!status.installed ? 'setup.state.notInstalled' : status.problem ? 'setup.state.problem' : 'setup.state.notLoggedIn')
  const problem = error ?? status?.problem
  const button = (key: string, label: string, act: () => void): JSX.Element => (
    <button key={key} data-testid={`worker-${key}-${id}`} disabled={busy !== null} onClick={act}>
      {label}
    </button>
  )
  const maker = id === 'claude' || id === 'chatgpt'
  return (
    <>
      <div className="choice-slot">
        <button data-testid={`worker-${id}`} className={`choice-card${on ? ' on' : ''}`} disabled={!usable} onClick={() => onPick(id)}>
          <b>{name}</b>
          <span className="hint about-agent" title={hint}>{hint}</span>
          {untried && <span className="hint">{t('setup.untried')}</span>}
          <span className="hint" data-testid={`worker-state-${id}`}>{state}</span>
        </button>
        {status && (!status.installed || status.problem) && button('install', t('setup.install'), () => void prepare('install'))}
        {status?.installed && !status.loggedIn && !status.problem && (maker || status.methods.length === 1) && button('login', t('setup.login'), () => void prepare('login'))}
        {status?.installed && !status.loggedIn && status.methods.length > 1 && status.methods.map((m) => button(`login-${m.id}`, m.name, () => void prepare('login', m.id)))}
        {on && usable && status.model && status.model.choices.length > 1 && (
          <select data-testid={`worker-model-${id}`} aria-label={t('setup.model')} title={t('setup.model')} value={status.model.current} onChange={(e) => void bridge.pickAgentModel(id, e.target.value).then(refresh)}>
            {status.model.choices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.name}
              </option>
            ))}
          </select>
        )}
        {status?.outdated && button('update', t('setup.update'), () => void prepare('install'))}
        {status?.terminal && button('terminal', t('setup.openTerminal'), () => void bridge.openAgentTerminal(id).then(refresh, (e: unknown) => setError(messageOf(e))))}
      </div>
      {problem && !busy && <span className="hint error choice-error" data-testid={`worker-error-${id}`}>{t('setup.prepareFailed', { name, reason: problem })}</span>}
    </>
  )
}

export function SettingsDialog({ t, locale, settings, firstRun, onChange, onClose, onFinish }: Props): JSX.Element {
  const [worker, setWorker] = useState(settings.worker)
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
  const next = { ...settings, worker, projectsDir }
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
