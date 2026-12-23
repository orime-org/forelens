import { useEffect, useState, type JSX } from 'react'
import type { Spending } from '../../../shared/workspace/records.js'
import { bridge } from '../bridge.js'
import type { Translate } from '../i18n.js'

interface Props {
  t: Translate
  locale: string
  root: string
  // An agent's name on screen.
  nameOf(agentId: string): string
}

// What the project used so far: the tokens of every agent call with how many came from the cache, and what every
// generation cost, newest first.
export function SpendingSection({ t, locale, root, nameOf }: Props): JSX.Element {
  const [all, setAll] = useState<Spending[] | null>(null)
  useEffect(() => {
    void bridge.loadSpending(root).then(setAll)
  }, [root])
  const number = new Intl.NumberFormat(locale)
  const time = new Intl.DateTimeFormat(locale, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  const usd = (n: number): string => t('money.usd', { amount: n.toFixed(n > 0 && n < 0.01 ? 4 : 2) })
  const calls = (all ?? []).filter((s) => s.kind === 'agent')
  const made = (all ?? []).filter((s) => s.kind === 'generation')
  const total = (key: 'input' | 'cached' | 'output'): string => number.format(calls.reduce((n, c) => n + (c.tokens?.[key] ?? 0), 0))
  return (
    <section className="field" data-testid="spending">
      <h3>{t('spending.title')}</h3>
      {all?.length === 0 && <span className="hint">{t('spending.none')}</span>}
      {calls.length > 0 && (
        <details open data-testid="spending-calls">
          <summary>{t('spending.calls', { n: calls.length, input: total('input'), cached: total('cached'), output: total('output') })}</summary>
          <div className="spending-list">
            <table>
              <thead>
                <tr>
                  <th>{t('spending.time')}</th>
                  <th>{t('spending.who')}</th>
                  <th>{t('spending.model')}</th>
                  <th className="number">{t('spending.input')}</th>
                  <th className="number">{t('spending.cached')}</th>
                  <th className="number">{t('spending.output')}</th>
                </tr>
              </thead>
              <tbody>
                {calls.map((c) => (
                  <tr key={c.id}>
                    <td>{time.format(new Date(c.at))}</td>
                    <td>{nameOf(c.agentId)}</td>
                    <td>{c.model ?? c.program}</td>
                    {c.tokens ? (
                      (['input', 'cached', 'output'] as const).map((k) => (
                        <td className="number" key={k}>
                          {number.format(c.tokens![k])}
                        </td>
                      ))
                    ) : (
                      <td className="number" colSpan={3}>
                        {t('spending.unreported')}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {made.length > 0 && (
        <details open data-testid="spending-generations">
          <summary>{t('spending.generations', { n: made.length, cost: usd(made.reduce((n, g) => n + (g.costUsd ?? 0), 0)) })}</summary>
          <div className="spending-list">
            <table>
              <thead>
                <tr>
                  <th>{t('spending.time')}</th>
                  <th>{t('spending.what')}</th>
                  <th>{t('spending.model')}</th>
                  <th className="number">{t('spending.cost')}</th>
                </tr>
              </thead>
              <tbody>
                {made.map((g) => (
                  <tr key={g.id}>
                    <td>{time.format(new Date(g.at))}</td>
                    <td>{g.failed ? t('spending.failed', { title: g.title }) : g.title}</td>
                    <td>{g.model ?? ''}</td>
                    <td className="number">{g.costUsd === null ? t('spending.unreported') : usd(g.costUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  )
}
