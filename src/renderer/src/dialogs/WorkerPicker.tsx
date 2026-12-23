import { useEffect, useRef, useState, type JSX } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { bridge, messageOf } from '../bridge.js'
import type { AppSettings } from '../bridge.js'
import type { Translate } from '../i18n.js'
import { programOf, type AgentStatus, type ListedAgent } from '../../../shared/agents.js'

interface Row {
  id: string
  name: string
  hint: string
  // Said in the row of an agent nobody has tried with ForeLens, unless it stands among others like it.
  untried: boolean
}

// Which of the user's agents does the work: a field naming the chosen one, which opens a list of them all. A row says
// whether its agent is installed and has the button for the next step: install, sign in or use. Claude Code, Codex, the
// agents tried with ForeLens, those already on this computer and the chosen one come first, then the rest.
export function WorkerPicker({ t, worker, onPick }: { t: Translate; worker: AppSettings['worker']; onPick(w: string): void }): JSX.Element {
  const [agents, setAgents] = useState<ListedAgent[]>([])
  const [listError, setListError] = useState<string | null>(null)
  const [statuses, setStatuses] = useState<Record<string, AgentStatus>>({})
  const [errors, setErrors] = useState<Record<string, string | null>>({})
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const alive = useRef(true)
  // The agent chosen when the dialog was opened stays where it is while another is picked.
  const chosen = useRef(worker)
  chosen.current ??= worker

  const fail = (id: string, why: string | null): void => setErrors((all) => ({ ...all, [id]: why }))
  const refresh = async (id: string): Promise<AgentStatus | null> => {
    const next = await bridge.agentStatus(programOf(id)).catch((e: unknown) => {
      if (alive.current) fail(id, messageOf(e))
      return null
    })
    if (alive.current && next) setStatuses((all) => ({ ...all, [id]: next }))
    return next
  }
  const prepare = async (id: string, step: 'install' | 'login', method?: string): Promise<void> => {
    fail(id, null)
    setStatuses((all) => (all[id] ? { ...all, [id]: { ...all[id], busy: step } } : all))
    const why = await bridge.prepareProgram(programOf(id), step, method).then(() => null, messageOf)
    if (alive.current && why) fail(id, why)
    // An agent the user has just installed or signed in to is the one they want.
    if ((await refresh(id))?.loggedIn && !why && alive.current) onPick(id)
  }
  // An installation started before this dialog was closed goes on, and the list waits for it again.
  const look = (id: string): void => void refresh(id).then((s) => (s?.busy && alive.current ? prepare(id, s.busy) : undefined))
  useEffect(() => {
    alive.current = true
    look('claude')
    look('chatgpt')
    bridge.listAgents().then(
      (all) => {
        if (!alive.current) return
        setAgents(all)
        for (const a of all) look(a.id)
      },
      (e: unknown) => alive.current && setListError(messageOf(e)),
    )
    return () => {
      alive.current = false
    }
  }, [])
  const ids = (which: (s: AgentStatus) => boolean): string => Object.keys(statuses).filter((id) => which(statuses[id]!)).join(' ')
  const usable = (s: AgentStatus | undefined): boolean => s?.installed === true && s.loggedIn
  const downloading = ids((s) => s.busy === 'install')
  useEffect(() => {
    // How far the downloads are; the makers' own installers do not say.
    const watched = downloading.split(' ').filter((id) => id && id !== 'claude' && id !== 'chatgpt')
    if (watched.length === 0) return
    const timer = setInterval(() => watched.forEach((id) => void refresh(id)), 1000)
    return () => clearInterval(timer)
  }, [downloading])
  const signedOut = ids((s) => s.installed && !s.loggedIn && !s.busy)
  useEffect(() => {
    // Coming back from a terminal or a browser, where the user may have signed in.
    if (!signedOut) return
    const again = (): void => signedOut.split(' ').forEach((id) => void refresh(id))
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [signedOut])

  const first = (a: ListedAgent): boolean => a.tried || a.found || a.id === chosen.current
  const row = (a: ListedAgent): Row => ({ id: a.id, name: a.name, hint: a.description, untried: !a.tried && first(a) })
  const front: Row[] = [
    { id: 'claude', name: 'Claude Code', hint: t('setup.worker.claude.hint'), untried: false },
    { id: 'chatgpt', name: 'Codex', hint: t('setup.worker.chatgpt.hint'), untried: false },
    ...agents.filter(first).sort((a, b) => Number(b.tried) - Number(a.tried)).map(row),
  ]
  const rest = agents.filter((a) => !first(a)).map(row)
  const matches = (r: Row): boolean => r.name.toLowerCase().includes(search.trim().toLowerCase())
  const nameOf = (id: string): string => [...front, ...rest].find((r) => r.id === id)?.name ?? id

  const stateOf = (id: string): string => {
    const s = statuses[id]
    if (!s) return t(errors[id] ? 'setup.state.unknown' : 'setup.state.checking')
    if (s.busy === 'install') return s.percent === null ? t('setup.state.busy.install') : t('setup.state.busy.download', { percent: s.percent })
    if (s.busy === 'login') return t('setup.state.busy.login')
    if (usable(s)) return t('setup.state.ready')
    return t(!s.installed ? 'setup.state.notInstalled' : s.problem ? 'setup.state.problem' : 'setup.state.notLoggedIn')
  }
  const problemOf = (id: string): string | null => (statuses[id]?.busy ? null : (errors[id] ?? statuses[id]?.problem ?? null))
  const terminal = (id: string): JSX.Element => (
    <button data-testid={`worker-terminal-${id}`} onClick={() => void bridge.openAgentTerminal(id).then(() => refresh(id), (e: unknown) => fail(id, messageOf(e)))}>
      {t('setup.openTerminal')}
    </button>
  )
  const show = ({ id, name, hint, untried }: Row): JSX.Element => {
    const s = statuses[id]
    const maker = id === 'claude' || id === 'chatgpt'
    const step = (key: string, label: string, act: () => void): JSX.Element => (
      <button key={key} data-testid={`worker-${key}-${id}`} disabled={s?.busy != null} onClick={act}>
        {label}
      </button>
    )
    const signIn = s?.installed && !s.loggedIn && !s.problem
    const several = signIn && !maker && s.methods.length > 1
    return (
      <li key={id} className="agent-row">
        <span className="agent-row-name">
          <b>{name}</b>
          <span className="hint" title={hint}>{untried ? `${t('setup.untried')} · ${hint}` : hint}</span>
        </span>
        {!(worker === id && usable(s)) && <span className="hint" data-testid={`worker-state-${id}`}>{stateOf(id)}</span>}
        {s && (!s.installed || s.problem) && step('install', t('setup.install'), () => void prepare(id, 'install'))}
        {signIn && s.terminal && terminal(id)}
        {signIn && (maker || s.methods.length === 1) && step('login', t('setup.login'), () => void prepare(id, 'login'))}
        {s?.outdated && step('update', t('setup.update'), () => void prepare(id, 'install'))}
        {usable(s) && (
          <button
            data-testid={`worker-${id}`}
            className={worker === id ? 'on' : ''}
            onClick={() => {
              onPick(id)
              list.current?.hidePopover()
            }}
          >
            {worker === id && <Check />}
            {t(worker === id ? 'setup.using' : 'setup.use')}
          </button>
        )}
        {several && <span className="agent-row-more">{s.methods.map((m) => step(`login-${m.id}`, m.name, () => void prepare(id, 'login', m.id)))}</span>}
        {problemOf(id) && <span className="hint error agent-row-more" data-testid={`worker-error-${id}`}>{t('setup.prepareFailed', { name, reason: problemOf(id)! })}</span>}
      </li>
    )
  }

  const now = worker ? statuses[worker] : undefined
  const shownRest = rest.filter(matches)
  return (
    <>
      <button className={`agent-field${open ? ' open' : ''}`} data-testid="worker-pick" popoverTarget="worker-list">
        <b>{worker ? nameOf(worker) : t('setup.pick')}</b>
        {worker && !usable(now) && <span className="hint">{stateOf(worker)}</span>}
        <ChevronDown />
      </button>
      <div ref={list} id="worker-list" popover="auto" className="menu agent-list" data-testid="worker-list" onToggle={(e) => setOpen(e.newState === 'open')}>
        <input data-testid="worker-search" type="search" value={search} placeholder={t('setup.search')} onChange={(e) => setSearch(e.target.value)} />
        <ul>
          {front.filter(matches).map(show)}
          {shownRest.length > 0 && <li className="menu-caption">{t('setup.untried')}</li>}
          {shownRest.map(show)}
          {listError && <li className="hint error" data-testid="agents-error">{t('setup.agentsFailed', { reason: listError })}</li>}
        </ul>
      </div>
      {worker && usable(now) && ((now!.model && now!.model.choices.length > 1) || now!.terminal) && (
        <div className="agent-chosen">
          {now!.model && now!.model.choices.length > 1 && (
            <select data-testid={`worker-model-${worker}`} aria-label={t('setup.model')} title={t('setup.model')} value={now!.model.current} onChange={(e) => void bridge.pickAgentModel(worker, e.target.value).then(() => refresh(worker))}>
              {now!.model.choices.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          {now!.terminal && terminal(worker)}
        </div>
      )}
      {/* What goes on while the list is closed. */}
      {Object.keys(statuses)
        .filter((id) => id !== worker && statuses[id]!.busy)
        .map((id) => (
          <span key={id} className="hint">{`${nameOf(id)} · ${stateOf(id)}`}</span>
        ))}
      <span className="hint">{t('setup.worker.hint')}</span>
    </>
  )
}
