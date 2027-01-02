import { useEffect, useState, type JSX } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Release } from '../../../shared/release.js'
import { bridge, messageOf } from '../bridge.js'
import type { Translate } from '../i18n.js'
import { useLinks } from '../workspace/ChatMarkdown.js'
import { Dialog } from './Dialog.js'

const LICENSE_URL = 'https://github.com/orime-org/forelens/blob/main/LICENSE'

// The version running, the one published last with what it changed, and ForeLens's own licence.
export function AboutDialog({ t, locale, onClose }: { t: Translate; locale: string; onClose(): void }): JSX.Element {
  const [current, setCurrent] = useState('')
  // Undefined while it is looked up, null while nothing is published.
  const [latest, setLatest] = useState<Release | null | undefined>(undefined)
  const [failed, setFailed] = useState<string | null>(null)
  const links = useLinks(t)
  const check = (): void => {
    setFailed(null)
    setLatest(undefined)
    bridge.latestRelease().then(setLatest, (error: unknown) => setFailed(messageOf(error)))
  }
  useEffect(() => {
    void bridge.appVersion().then(setCurrent)
    check()
  }, [])
  const online = failed
    ? t('about.unknown')
    : latest === undefined
      ? t('about.checking')
      : latest === null
        ? t('about.unpublished')
        : `${latest.version} · ${new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(latest.at))}`
  return (
    <Dialog title={t('menu.about')} className="settings-dialog" testId="about-panel" onClose={onClose}>
      <dl className="facts">
        <dt>{t('about.current')}</dt>
        <dd data-testid="about-current">{current}</dd>
        <dt>{t('about.latest')}</dt>
        <dd data-testid="about-latest">{online}</dd>
        <dt>{t('about.license')}</dt>
        <dd>
          <a
            href={LICENSE_URL}
            onClick={(e) => {
              e.preventDefault()
              void bridge.openLink(LICENSE_URL)
            }}
          >
            Apache License 2.0
          </a>
          <span className="hint">© 2026 Orime, Inc.</span>
        </dd>
      </dl>
      <section className="field" data-testid="about-updates">
        <div className="row-actions spread">
          <h3>{t('about.updates')}</h3>
          {latest?.newer ? (
            <button className="primary" data-testid="about-download" onClick={() => void bridge.openLink(latest.url)}>
              {t('about.download', { version: latest.version })}
            </button>
          ) : (
            <button data-testid="about-check" disabled={!failed && latest === undefined} onClick={check}>
              {t('about.check')}
            </button>
          )}
        </div>
        {failed ? (
          <span className="hint error">{t('about.checkFailed', { reason: failed })}</span>
        ) : (
          latest && !latest.newer && !current.endsWith('-dev') && <span className="hint">{t('about.upToDate')}</span>
        )}
        {latest?.notes && (
          <div className="markdown release-notes">
            <Markdown remarkPlugins={[remarkGfm]} components={links}>
              {latest.notes}
            </Markdown>
          </div>
        )}
      </section>
    </Dialog>
  )
}
