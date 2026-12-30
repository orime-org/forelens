import { useCallback, useEffect, useState, type JSX } from 'react'
import type { OutsideState, OutsideTool } from '../../../shared/outside-tools.js'
import { bridge, messageOf } from '../bridge.js'
import type { Translate } from '../i18n.js'

// The programs and services of others the crew may use: with a `root`, those of that project; null, those of every one.
// They are kept as soon as they are added, whatever the dialog around them does.
export function OutsideToolsSection({ t, root }: { t: Translate; root: string | null }): JSX.Element {
  const [tools, setTools] = useState<OutsideTool[]>([])
  const [pasted, setPasted] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const load = useCallback((): Promise<void> => bridge.outsideTools(root).then(setTools), [root])
  useEffect(() => void load(), [load])
  const add = async (): Promise<void> => {
    try {
      const read = await bridge.addOutsideTools(root, pasted)
      setProblem(read ? null : t('outside.unreadable'))
      if (read) setPasted('')
      await load()
    } catch (error) {
      setProblem(messageOf(error))
    }
  }
  return (
    <section className="field" data-testid="outside-tools">
      <h3>{t('outside.title')}</h3>
      <span className="hint">{t(root ? 'outside.hint.project' : 'outside.hint.all')}</span>
      {tools.map((tool) => (
        <ToolRow key={tool.id} t={t} tool={tool} onChanged={() => void load()} />
      ))}
      <textarea
        className="outside-paste"
        data-testid="outside-paste"
        rows={2}
        value={pasted}
        placeholder={t('outside.paste')}
        spellCheck={false}
        onChange={(e) => {
          setPasted(e.target.value)
          setProblem(null)
        }}
      />
      <div className="row-actions">
        <button data-testid="outside-add" disabled={!pasted.trim()} onClick={() => void add()}>
          {t('outside.add')}
        </button>
      </div>
      {problem && <span className="hint error">{problem}</span>}
    </section>
  )
}

function ToolRow({ t, tool, onChanged }: { t: Translate; tool: OutsideTool; onChanged(): void }): JSX.Element {
  // null while it is being asked.
  const [state, setState] = useState<OutsideState | null>(null)
  const [signingIn, setSigningIn] = useState(false)
  const check = useCallback((): void => {
    setState(null)
    void bridge.checkOutsideTool(tool.id).then(setState, (error: unknown) => setState({ problem: messageOf(error) }))
  }, [tool.id])
  useEffect(check, [check])
  const signIn = (): void => {
    setState(null)
    setSigningIn(true)
    void bridge
      .signInToOutsideTool(tool.id)
      .then(setState, (error: unknown) => setState({ problem: messageOf(error), signIn: true }))
      .finally(() => setSigningIn(false))
  }
  const said =
    state === null
      ? t(signingIn ? 'outside.signingIn' : 'outside.checking')
      : 'tools' in state
        ? t('outside.works', { n: state.tools.length })
        : state.signIn
          ? t('outside.wantsSignIn')
          : t('outside.fails', { reason: state.problem })
  return (
    <div className="outside-tool" data-testid="outside-tool">
      <div className="row-actions spread">
        <strong>{tool.name}</strong>
        <span className="row-actions">
          {state && 'problem' in state && (
            <button data-testid={state.signIn ? 'outside-sign-in' : 'outside-again'} onClick={state.signIn ? signIn : check}>
              {t(state.signIn ? 'outside.signIn' : 'outside.again')}
            </button>
          )}
          <button data-testid="outside-remove" onClick={() => void bridge.removeOutsideTool(tool.id).then(onChanged)}>
            {t('outside.remove')}
          </button>
        </span>
      </div>
      <code className="path" title={tool.where}>
        {tool.where}
      </code>
      <span
        className={`hint${state && 'problem' in state && !state.signIn ? ' error' : ''}`}
        data-testid="outside-state"
        title={state && 'tools' in state ? state.tools.join('\n') : undefined}
      >
        {said}
      </span>
      {tool.always && (
        <div className="row-actions spread">
          <span className="hint">{t('outside.isAlways')}</span>
          <button data-testid="outside-ask-again" onClick={() => void bridge.askAgainForOutsideTool(tool.id).then(onChanged)}>
            {t('outside.askAgain')}
          </button>
        </div>
      )}
    </div>
  )
}
