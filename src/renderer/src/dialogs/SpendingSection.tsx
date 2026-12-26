import { useEffect, useRef, useState, type JSX } from 'react'
import { timeFormat } from '../app/time-format.js'
import type { Spending } from '../../../shared/workspace/records.js'
import { bridge } from '../bridge.js'
import type { Translate } from '../i18n.js'
import { Dialog } from './Dialog.js'

interface Props {
  t: Translate
  locale: string
  root: string
  // An agent's name on screen.
  nameOf(agentId: string): string
}
type Call = Extract<Spending, { kind: 'agent' }>
type Generation = Extract<Spending, { kind: 'generation' }>
const TOKENS = ['input', 'cached', 'output'] as const

// What the project used so far: every record, and the totals; null until it is read.
function useSpending({ t, locale, root }: Omit<Props, 'nameOf'>): Omit<DialogProps, 't' | 'locale' | 'nameOf' | 'onClose'> | null {
  const [all, setAll] = useState<Spending[] | null>(null)
  useEffect(() => {
    void bridge.loadSpending(root).then(setAll)
  }, [root])
  const number = new Intl.NumberFormat(locale)
  const usd = (n: number): string => t('money.usd', { amount: n.toFixed(n > 0 && n < 0.01 ? 4 : 2) })
  const calls = (all ?? []).filter((s) => s.kind === 'agent')
  const made = (all ?? []).filter((s) => s.kind === 'generation')
  const [input, cached, output] = TOKENS.map((key) => number.format(calls.reduce((n, c) => n + (c.tokens?.[key] ?? 0), 0))) as [string, string, string]
  const callTotals = t('spending.calls', { n: calls.length, input, cached, output })
  const madeTotals = t('spending.generations', { n: made.length, cost: usd(made.reduce((n, g) => n + (g.costUsd ?? 0), 0)) })
  return all && { calls, callTotals, made, madeTotals, number, usd }
}

// Every record on its own, opened at the one a link names.
export function SpendingRecords({ shown, onClose, ...props }: Props & { shown?: string | undefined; onClose(): void }): JSX.Element | null {
  const used = useSpending(props)
  return used && <SpendingDialog {...props} {...used} shown={shown} onClose={onClose} />
}

// The totals; every record is in a dialog of its own.
export function SpendingSection(props: Props): JSX.Element {
  const { t } = props
  const used = useSpending(props)
  const [open, setOpen] = useState(false)
  const { calls, callTotals, made, madeTotals } = used ?? { calls: [], made: [] }
  const any = calls.length + made.length > 0
  return (
    <section className="field" data-testid="spending">
      <div className="row-actions spread">
        <h3>{t('spending.title')}</h3>
        {any && (
          <button data-testid="spending-open" onClick={() => setOpen(true)}>
            {t('spending.details')}
          </button>
        )}
      </div>
      {used && !any && <span className="hint">{t('spending.none')}</span>}
      {calls.length > 0 && <span data-testid="spending-call-totals">{callTotals}</span>}
      {made.length > 0 && <span data-testid="spending-generation-totals">{madeTotals}</span>}
      {open && used && <SpendingDialog {...props} {...used} onClose={() => setOpen(false)} />}
    </section>
  )
}

interface DialogProps extends Omit<Props, 'root' | 'locale'> {
  calls: Call[]
  callTotals: string
  made: Generation[]
  madeTotals: string
  number: Intl.NumberFormat
  usd(amount: number): string
  shown?: string | undefined
  onClose(): void
}

// Every agent call with its tokens and every generation with its cost, newest first, on a tab each.
function SpendingDialog({ t, nameOf, calls, callTotals, made, madeTotals, number, usd, shown, onClose }: DialogProps): JSX.Element {
  const [tab, setTab] = useState<'calls' | 'generations'>(calls.length > 0 && !made.some((g) => g.id === shown) ? 'calls' : 'generations')
  const time = timeFormat()
  const named = useRef<HTMLTableRowElement>(null)
  useEffect(() => {
    named.current?.scrollIntoView({ block: 'center' })
  }, [])
  const row = (id: string): object => (id === shown ? { ref: named, className: 'named', 'data-testid': 'spending-named' } : {})
  return (
    <Dialog title={t('spending.title')} className="spending-dialog" testId="spending-details" onClose={onClose}>
      <div className="agent-tabs" role="tablist">
        {(['calls', 'generations'] as const).map((k) => (
          <button key={k} role="tab" data-testid={`spending-tab-${k}`} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {t(`spending.tab.${k}`)}
          </button>
        ))}
      </div>
      <p data-testid="spending-totals">{tab === 'calls' ? callTotals : madeTotals}</p>
      <div className="spending-list">
        {tab === 'calls' ? (
          <table data-testid="spending-calls">
            <thead>
              <tr>
                <th>{t('spending.time')}</th>
                <th>{t('spending.who')}</th>
                <th>{t('spending.model')}</th>
                {TOKENS.map((k) => (
                  <th className="number" key={k}>
                    {t(`spending.${k}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {calls.map((c) => (
                <tr key={c.id} {...row(c.id)}>
                  <td>{time.format(new Date(c.at))}</td>
                  <td>{nameOf(c.agentId)}</td>
                  <td>{c.model ?? c.program}</td>
                  {c.tokens ? (
                    TOKENS.map((k) => (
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
        ) : (
          <table data-testid="spending-generations">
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
                <tr key={g.id} {...row(g.id)}>
                  <td>{time.format(new Date(g.at))}</td>
                  <td>{g.failed ? t('spending.failed', { title: g.title }) : g.title}</td>
                  <td>{g.model ?? ''}</td>
                  <td className="number">{g.costUsd === null ? t('spending.unreported') : usd(g.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Dialog>
  )
}
