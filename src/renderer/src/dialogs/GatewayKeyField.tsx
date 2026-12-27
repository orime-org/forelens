import { useEffect, useState, type JSX } from 'react'
import { bridge } from '../bridge.js'
import type { Translate } from '../i18n.js'

interface Props {
  t: Translate
  // A new key as typed; the dialog saves it.
  value: string
  onChange(key: string): void
  hint: string
  error?: string | null
}

// The key everything is generated with. A saved one shows its last four characters and a Change button, and Esc or
// Cancel goes back from changing it; the rest of it stays in the main process. One that is missing, or that the system can no longer read, is asked for.
export function GatewayKeyField({ t, value, onChange, hint, error }: Props): JSX.Element {
  const [saved, setSaved] = useState<string | null | undefined>(undefined)
  const [changing, setChanging] = useState(false)
  useEffect(() => {
    void bridge.gatewayKeyEnd().then(setSaved, () => setSaved(null))
  }, [])
  // Both ask somebody who is not signed in to sign in or sign up first.
  const page = `https://token.orime.ai/${saved === null ? 'keys' : 'usage'}`
  const keep = (): void => {
    setChanging(false)
    onChange('')
  }
  return (
    <section className="field">
      <h3>{t('setup.gatewayKey')}</h3>
      <div className="row-actions">
        {saved === null || changing ? (
          <input
            data-testid="gateway-key"
            type="password"
            autoFocus={changing}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              // Goes back to the saved key; the dialog stays open.
              if (!changing || e.key !== 'Escape') return
              e.preventDefault()
              keep()
            }}
          />
        ) : (
          <code className="path" data-testid="gateway-key-saved">
            {saved === undefined ? '' : `•••• ${saved}`}
          </code>
        )}
        {changing ? (
          <button data-testid="gateway-key-keep" onClick={keep}>
            {t('dialog.cancel')}
          </button>
        ) : (
          saved !== null && (
            <button data-testid="gateway-key-change" disabled={saved === undefined} onClick={() => setChanging(true)}>
              {t('newProject.gatewayKey.change')}
            </button>
          )
        )}
      </div>
      <span className={`hint${error ? ' error' : ''}`}>{error ?? hint}</span>
      {saved !== undefined && (
        <a
          data-testid="gateway-key-link"
          href={page}
          onClick={(e) => {
            e.preventDefault()
            void bridge.openLink(page)
          }}
        >
          {t(saved === null ? 'setup.gatewayKey.get' : 'setup.gatewayKey.usage')}
        </a>
      )}
    </section>
  )
}
