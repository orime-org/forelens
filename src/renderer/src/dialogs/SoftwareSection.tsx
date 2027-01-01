import { useCallback, useEffect, useState, type JSX } from 'react'
import type { Software } from '../../../shared/settings.js'
import { bridge } from '../bridge.js'
import type { Translate } from '../i18n.js'

// The other software the crew operates without asking, each with a way back. Nothing is shown while there is none.
export function SoftwareSection({ t }: { t: Translate }): JSX.Element | null {
  const [allowed, setAllowed] = useState<Software[]>([])
  const load = useCallback((): Promise<void> => bridge.allowedSoftware().then(setAllowed), [])
  useEffect(() => void load(), [load])
  if (allowed.length === 0) return null
  return (
    <section className="field" data-testid="software">
      <h3>{t('computer.title')}</h3>
      <span className="hint">{t('computer.hint')}</span>
      {allowed.map(({ id, name }) => (
        <div key={id} className="row-actions spread">
          <strong>{name}</strong>
          <button data-testid="software-ask-again" onClick={() => void bridge.askAgainForSoftware(id).then(load)}>
            {t('outside.askAgain')}
          </button>
        </div>
      ))}
    </section>
  )
}
