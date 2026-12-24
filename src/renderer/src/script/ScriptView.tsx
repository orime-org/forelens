import { useEffect, useState, type JSX } from 'react'
import { aspectOf } from '../../../shared/picture.js'
import { sceneLabel, type Translate } from '../i18n.js'
import { bridge } from '../bridge.js'
import type { Workspace, WorkspaceAction } from '../app/workspace.js'
import { decodeText, PAPERS, paperName, plannedShots, type Paper } from './papers.js'
import { ScriptDocument, type ScriptMark } from './ScriptDocument.js'

export function scriptMarks(ws: Workspace, dispatch: (a: WorkspaceAction) => void): ScriptMark[] {
  return ws.annotations.flatMap((a) => {
    if (a.on.kind !== 'script') return []
    const task = ws.tasks.find((k) => k.id === a.taskId)
    return [
      {
        quote: a.on.quote,
        done: task?.status === 'done',
        onOpen: () => {
          if (task) dispatch({ type: 'selectAgent', agentId: task.agentId, tab: 'tasks' })
        },
      },
    ]
  })
}

// The film's plan the user agreed on with the director: the whole film, then what each scene adds.
function FilmPlan({ ws, t }: { ws: Workspace; t: Translate }): JSX.Element {
  const { style, music, format } = ws.project
  const rows = (items: [string, string][]): JSX.Element => (
    <dl className="plan-rows">
      {items.filter(([, words]) => words).map(([name, words]) => (
        <div key={name}>
          <dt>{t(name)}</dt>
          <dd>{words}</dd>
        </div>
      ))}
    </dl>
  )
  return (
    <section data-testid="film-plan">
      {rows([['plan.style', style], ['plan.aspect', aspectOf(format)], ['plan.music', music]])}
      {ws.scenes.map((s, i) => (s.light || s.music) && (
        <div key={s.id}>
          <h4>{sceneLabel(t, i, s.title)}</h4>
          {rows([['plan.light', s.light], ['plan.music', s.music]])}
        </div>
      ))}
    </section>
  )
}

function Shots({ ws, t }: { ws: Workspace; t: Translate }): JSX.Element {
  return (
    <>
      {ws.scenes.map((s, i) => {
        const { about, shots } = plannedShots(s.summary)
        return (
          <section key={s.id}>
            <h4>{sceneLabel(t, i, s.title)}</h4>
            {about && <p>{about}</p>}
            <ol>{shots.map((shot, n) => <li key={n}>{shot}</li>)}</ol>
          </section>
        )
      })}
    </>
  )
}

// A text is shown as it is; any other file opens in the program the system picks.
function Original({ root, path, t }: { root: string; path: string; t: Translate }): JSX.Element {
  const readable = /\.(txt|md|markdown)$/i.test(path)
  const [text, setText] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    setText(null)
    setProblem(null)
    if (!readable) return
    let gone = false
    bridge.readProjectFile(root, path).then((bytes) => gone || setText(decodeText(bytes)), () => gone || setProblem('link.missing'))
    return () => {
      gone = true
    }
  }, [root, path])
  return (
    <>
      <h3>{paperName(path)}</h3>
      {!readable && (
        <button className="look" onClick={() => void bridge.openLink(path.split('/').map(encodeURIComponent).join('/')).then(setProblem)}>
          {t('paper.openFile')}
        </button>
      )}
      {problem && <p className="hint">{t(problem)}</p>}
      {text !== null && <p data-testid="original-text">{text}</p>}
    </>
  )
}

// One of the film's papers across the main area, like an agent's page.
export function ScriptView({ ws, paper, onPaper, dispatch, t, onClose, onAnnotate }: { ws: Workspace; paper: Paper; onPaper(paper: Paper): void; dispatch(a: WorkspaceAction): void; t: Translate; onClose(): void; onAnnotate(quote: string, at: { x: number; y: number }): void }): JSX.Element {
  const { original, style } = ws.project
  const empty = (key: string): JSX.Element => <p className="none">{t(key)}</p>
  return (
    <>
      <div className="page-bar">
        <div className="agent-tabs" role="tablist">
          {PAPERS.map((k) => (
            <button key={k} role="tab" data-testid={`paper-tab-${k}`} className={paper === k ? 'on' : ''} onClick={() => onPaper(k)}>
              {t(`paper.${k}`)}
            </button>
          ))}
        </div>
        <span className="sp" />
        {paper === 'script' && <span className="hint">{t('script.maintainedBy')}</span>}
        <button data-testid="script-close" onClick={onClose}>
          {t('dialog.close')}
        </button>
      </div>
      <div className="script-view" data-testid="script-view">
        {paper === 'script' ? (
          <ScriptDocument script={ws.script} onChange={(script) => dispatch({ type: 'editScript', script })} onAnnotate={onAnnotate} marks={scriptMarks(ws, dispatch)} t={t} />
        ) : (
          <div className="paper-page" key={paper}>
            {paper === 'original' && (original && ws.project.root ? <Original root={ws.project.root} path={original} t={t} /> : empty('paper.noOriginalHint'))}
            {paper === 'plan' && (style ? <FilmPlan ws={ws} t={t} /> : empty('paper.noPlanHint'))}
            {paper === 'shots' && (ws.scenes.some((s) => plannedShots(s.summary).shots.length > 0) ? <Shots ws={ws} t={t} /> : empty('paper.noShotsHint'))}
          </div>
        )}
      </div>
    </>
  )
}
