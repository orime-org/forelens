import { useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX } from 'react'
import { aspectOf } from '../../../shared/picture.js'
import { sceneLabel, type Translate } from '../i18n.js'
import { bridge } from '../bridge.js'
import type { Workspace, WorkspaceAction } from '../app/workspace.js'
import { decodeText, PAPERS, paperName, plannedShots, withShots, type Paper } from './papers.js'
import { Notable, type TextMark, type TextNote } from './Notable.js'
import { ScriptDocument } from './ScriptDocument.js'

export function paperMarks(ws: Workspace, paper: Paper, dispatch: (a: WorkspaceAction) => void): TextMark[] {
  return ws.annotations.flatMap((a) => {
    if (a.on.kind !== 'script' || (a.on.paper ?? 'script') !== paper) return []
    const task = ws.tasks.find((k) => k.id === a.taskId)
    return [
      {
        id: a.id,
        quote: a.on.quote,
        ...(a.on.sceneId ? { sceneId: a.on.sceneId } : {}),
        done: task?.status === 'done',
        onOpen: () => {
          if (task) dispatch({ type: 'selectAgent', agentId: task.agentId, tab: 'tasks' })
        },
      },
    ]
  })
}

// Words of a document the user writes in on the spot. The browser owns the text while they type; it is replaced only
// when it changed elsewhere.
function Editable({ value, onChange, onDone, t }: { value: string; onChange(value: string): void; onDone?(): void; t: Translate }): JSX.Element {
  const el = useRef<HTMLDivElement>(null)
  const written = useRef<string | null>(null)
  useLayoutEffect(() => {
    // A new line at the end is not kept in the document, and must not be taken from under the caret either.
    if (written.current !== null && value.replace(/\s/g, '') === written.current.replace(/\s/g, '')) return
    written.current = value
    el.current!.textContent = value
  }, [value])
  return (
    <div
      ref={el}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      data-placeholder={t('paper.write')}
      onInput={(e) => {
        written.current = e.currentTarget.textContent ?? ''
        onChange(written.current)
      }}
      onBlur={onDone}
    />
  )
}

type Writing = { ws: Workspace; dispatch(a: WorkspaceAction): void; t: Translate }

// The film's plan the user agreed on with the director: the whole film, then what each scene adds. The shape of the
// picture is changed through the director, since every camera is placed for it.
function FilmPlan({ ws, dispatch, t }: Writing): JSX.Element {
  const { style, music, format } = ws.project
  const row = (name: string, words: JSX.Element | string): JSX.Element => (
    <div>
      <dt>{t(name)}</dt>
      <dd>{words}</dd>
    </div>
  )
  return (
    <div data-testid="film-plan">
      {!style && <p className="none">{t('paper.noPlanHint')}</p>}
      <dl className="plan-rows">
        {row('plan.style', <Editable value={style} onChange={(words) => dispatch({ type: 'editPlan', style: words })} t={t} />)}
        {row('plan.aspect', aspectOf(format))}
        {row('plan.music', <Editable value={music} onChange={(words) => dispatch({ type: 'editPlan', music: words })} t={t} />)}
      </dl>
      {ws.scenes.map((s, i) => (
        <section key={s.id} data-scene={s.id}>
          <h4>{sceneLabel(t, i, s.title)}</h4>
          <dl className="plan-rows">
            {row('plan.light', <Editable value={s.light} onChange={(light) => dispatch({ type: 'editScene', sceneId: s.id, light })} t={t} />)}
            {row('plan.music', <Editable value={s.music} onChange={(words) => dispatch({ type: 'editScene', sceneId: s.id, music: words })} t={t} />)}
          </dl>
        </section>
      ))}
    </div>
  )
}

function Shots({ ws, dispatch, t }: Writing): JSX.Element {
  return (
    <>
      {ws.scenes.map((s, i) => {
        const { about, shots } = plannedShots(s.summary)
        const write = (words: string, all: string[]): void => dispatch({ type: 'editScene', sceneId: s.id, summary: withShots(words, all) })
        return (
          <section key={s.id} data-scene={s.id}>
            <h4>{sceneLabel(t, i, s.title)}</h4>
            <Editable value={about} onChange={(words) => write(words, shots)} t={t} />
            <ol>
              {shots.map((shot, n) => (
                <li key={n}>
                  {/* A shot is one line; one left empty is taken out. */}
                  <Editable value={shot} onChange={(words) => write(about, shots.with(n, words.replaceAll('\n', ' ')))} onDone={() => shots.some((x) => !x.trim()) && write(about, shots.filter((x) => x.trim()))} t={t} />
                </li>
              ))}
            </ol>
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
export function ScriptView({ ws, paper, shown, onPaper, dispatch, t, onClose, onAnnotate }: { ws: Workspace; paper: Paper; shown: ReadonlySet<string>; onPaper(paper: Paper): void; dispatch(a: WorkspaceAction): void; t: Translate; onClose(): void; onAnnotate(note: TextNote, at: { x: number; y: number }): void }): JSX.Element {
  const { original, style } = ws.project
  const marks = useMemo(() => paperMarks(ws, paper, dispatch), [ws.annotations, ws.tasks, paper, dispatch])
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
        {paper !== 'original' && <span className="hint">{t('script.maintainedBy')}</span>}
        <button data-testid="script-close" onClick={onClose}>
          {t('dialog.close')}
        </button>
      </div>
      <div className="script-view" data-testid="script-view">
        {paper === 'script' ? (
          <ScriptDocument script={ws.script} onChange={(script) => dispatch({ type: 'editScript', script })} onAnnotate={onAnnotate} marks={marks} shown={shown} t={t} />
        ) : (
          <Notable className="paper-page" key={paper} marks={marks} shown={shown} onAnnotate={onAnnotate} t={t}>
            {paper === 'original' && (original && ws.project.root ? <Original root={ws.project.root} path={original} t={t} /> : empty('paper.noOriginalHint'))}
            {paper === 'plan' && (style || ws.scenes.length > 0 ? <FilmPlan ws={ws} dispatch={dispatch} t={t} /> : empty('paper.noPlanHint'))}
            {paper === 'shots' && (ws.scenes.some((s) => plannedShots(s.summary).shots.length > 0) ? <Shots ws={ws} dispatch={dispatch} t={t} /> : empty('paper.noShotsHint'))}
          </Notable>
        )}
      </div>
    </>
  )
}
