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

// The key everything is generated with. A saved one shows its last four characters and a Change button; the rest stays
// in the main process. One that is missing, or that the system can no longer read, is asked for.
export function GatewayKeyField({ t, value, onChange, hint, error }: Props): JSX.Element {
  const [saved, setSaved] = useState<string | null | undefined>(undefined)
  const [changing, setChanging] = useState(false)
  useEffect(() => {
    void bridge.gatewayKeyEnd().then(setSaved, () => setSaved(null))
  }, [])
  return (
    <section className="field">
      <h3>{t('setup.gatewayKey')}</h3>
      {saved === null || changing ? (
        <>
          <input data-testid="gateway-key" type="password" autoFocus={changing} value={value} onChange={(e) => onChange(e.target.value)} />
          <span className={`hint${error ? ' error' : ''}`}>{error ?? hint}</span>
        </>
      ) : (
        <div className="row-actions">
          <code className="path" data-testid="gateway-key-saved">
            {saved === undefined ? '' : `•••• ${saved}`}
          </code>
          <button data-testid="gateway-key-change" disabled={saved === undefined} onClick={() => setChanging(true)}>
            {t('newProject.gatewayKey.change')}
          </button>
        </div>
      )}
    </section>
  )
}
