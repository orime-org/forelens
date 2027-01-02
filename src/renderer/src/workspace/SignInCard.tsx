import { useEffect, useState, type JSX } from 'react'
import { ACCOUNTS, type AgentStatus, type Program } from '../../../shared/agents.js'
import { bridge, messageOf } from '../bridge.js'
import type { Translate } from '../i18n.js'

// Under the word that an agent cannot work since it is not installed or not signed in: the button that puts it right.
// Once it is, `onReady` has the work go on. The user may also have signed in elsewhere, or picked another agent: trying
// again is always there.
export function SignInCard({ t, program, onReady }: { t: Translate; program: Program; onReady(): void }): JSX.Element {
  const [status, setStatus] = useState<AgentStatus | null>(null)
  const [busy, setBusy] = useState<'install' | 'login' | null>(null)
  const [why, setWhy] = useState<string | null>(null)
  const look = (): Promise<AgentStatus | null> =>
    bridge.agentStatus(program).then(
      (s) => {
        setStatus(s)
        return s
      },
      (e: unknown) => {
        setWhy(messageOf(e))
        return null
      },
    )
  useEffect(() => void look(), [program])
  const prepare = async (step: 'install' | 'login', method?: string): Promise<void> => {
    setWhy(null)
    setBusy(step)
    const failed = await bridge.prepareProgram(program, step, method).then(() => null, messageOf)
    const now = await look()
    setBusy(null)
    if (failed) setWhy(failed)
    else if (now?.loggedIn) onReady()
  }
  const methods = status && status.methods.length > 1 ? status.methods : [{ id: undefined, name: ACCOUNTS[program] }]
  return (
    <div className="sign-in-card" data-testid="sign-in-card">
      {busy && <span className="hint">{t(`setup.state.busy.${busy}`)}</span>}
      <div className="row-actions">
        {!busy && status && !status.installed && (
          <button className="primary" data-testid="sign-in-install" onClick={() => void prepare('install')}>
            {t('setup.install')}
          </button>
        )}
        {!busy &&
          status?.installed &&
          methods.map(({ id, name }) => (
            <button key={name ?? ''} className="primary" data-testid="sign-in" onClick={() => void prepare('login', id)}>
              {name ? t('setup.loginTo', { account: name }) : t('setup.login')}
            </button>
          ))}
        <button data-testid="sign-in-again" onClick={onReady}>
          {t('agent.tryAgain')}
        </button>
      </div>
      {why && <span className="hint error">{why}</span>}
    </div>
  )
}
