import { useEffect, useRef, useState, type JSX } from 'react'
import { Menu } from 'lucide-react'
import { COPIED, PROGRAMS, THIRD_PARTY } from '../../../shared/third-party.js'
import { bridge } from '../bridge.js'
import type { Translate } from '../i18n.js'
import { AboutDialog } from './AboutDialog.js'
import { Dialog } from './Dialog.js'

// The menu at the top right: settings, about, and the third-party software ForeLens is built on, each on its own.
export function AppMenu({ t, locale, onSettings }: { t: Translate; locale: string; onSettings(): void }): JSX.Element {
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState<'about' | 'thirdParty' | null>(null)
  const menu = useRef<HTMLDivElement>(null)
  // The macOS menu bar has an About of its own to open it.
  useEffect(() => bridge.onShowAbout(() => setShown('about')), [])
  const pick = (run: () => void): void => {
    menu.current?.hidePopover()
    run()
  }
  return (
    <>
      <button data-testid="app-menu" className={`icon-button${open ? ' open' : ''}`} title={t('menu.title')} popoverTarget="app-menu-list">
        <Menu />
      </button>
      <div ref={menu} id="app-menu-list" popover="auto" className="menu" data-testid="app-menu-list" onToggle={(e) => setOpen(e.newState === 'open')}>
        <button data-testid="menu-settings" onClick={() => pick(onSettings)}>
          {t('settings.title')}
        </button>
        <button data-testid="menu-about" onClick={() => pick(() => setShown('about'))}>
          {t('settings.about')}
        </button>
        <button data-testid="menu-third-party" onClick={() => pick(() => setShown('thirdParty'))}>
          {t('about.thirdParty')}
        </button>
      </div>
      {shown === 'about' && <AboutDialog t={t} locale={locale} onClose={() => setShown(null)} />}
      {shown === 'thirdParty' && (
        <Dialog title={t('about.thirdParty')} testId="third-party-panel" onClose={() => setShown(null)}>
          <ul className="third-party" data-testid="third-party">
            {COPIED.map((p) => (
              <li key={p.name}>
                {p.name} · {p.author} · {p.license}
              </li>
            ))}
            {[...THIRD_PARTY, ...PROGRAMS].map((p) => (
              <li key={p.name}>
                {p.name} · {p.license}
              </li>
            ))}
          </ul>
        </Dialog>
      )}
    </>
  )
}
