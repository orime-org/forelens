import { useEffect, useRef, useState, type JSX } from 'react'
import { THIRD_PARTY } from '../../../shared/third-party.js'
import type { Translate } from '../i18n.js'
import { Dialog } from './Dialog.js'

// The menu at the top right: settings, about, and the third-party software ForeLens is built on, each on its own.
export function AppMenu({ t, onSettings }: { t: Translate; onSettings(): void }): JSX.Element {
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState<'about' | 'thirdParty' | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent): void => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])
  const pick = (run: () => void): void => {
    setOpen(false)
    run()
  }
  return (
    <div className="app-menu" ref={box}>
      <button data-testid="app-menu" className={open ? 'open' : ''} title={t('menu.title')} onClick={() => setOpen(!open)}>
        ☰
      </button>
      {open && (
        <ul className="app-menu-list" data-testid="app-menu-list">
          <li>
            <button data-testid="menu-settings" onClick={() => pick(onSettings)}>
              {t('settings.title')}
            </button>
          </li>
          <li>
            <button data-testid="menu-about" onClick={() => pick(() => setShown('about'))}>
              {t('settings.about')}
            </button>
          </li>
          <li>
            <button data-testid="menu-third-party" onClick={() => pick(() => setShown('thirdParty'))}>
              {t('about.thirdParty')}
            </button>
          </li>
        </ul>
      )}
      {shown === 'about' && (
        <Dialog title={t('settings.about')} testId="about-panel" onClose={() => setShown(null)}>
          <p>{t('about.credits', { author: 'Sam Wasserman', site: 'wassermanproductions.com' })}</p>
        </Dialog>
      )}
      {shown === 'thirdParty' && (
        <Dialog title={t('about.thirdParty')} testId="third-party-panel" onClose={() => setShown(null)}>
          <ul className="third-party" data-testid="third-party">
            {THIRD_PARTY.map((p) => (
              <li key={p.name}>
                {p.name} · {p.license}
              </li>
            ))}
          </ul>
        </Dialog>
      )}
    </div>
  )
}
