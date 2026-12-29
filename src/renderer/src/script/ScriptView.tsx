import { useEffect, useMemo, useState, type JSX } from 'react'
import { aspectOf } from '../../../shared/picture.js'
import type { Acting } from '../../../shared/workspace/records.js'
import { sceneLabel, type Translate } from '../i18n.js'
import { bridge } from '../bridge.js'
import type { Workspace, WorkspaceAction } from '../app/workspace.js'
import { decodeText, PAPERS, paperName, type Paper } from './papers.js'
import { grouped, piecesOf, type Piece } from '../../../shared/workspace/things.js'
import { plannedShots } from '../../../shared/workspace/acting.js'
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

// The film's plan the user agreed on with the director: the whole film, then what each scene adds.
function FilmPlan({ ws, t }: { ws: Workspace; t: Translate }): JSX.Element {
  const { style, music, format } = ws.project
  const rows = (words: Record<string, string>): JSX.Element => (
    <dl className="plan-rows">
      {Object.entries(words).map(
        ([name, text]) =>
          text && (
            <div key={name}>
              <dt>{t(`plan.${name}`)}</dt>
              <dd>{text}</dd>
            </div>
          ),
      )}
    </dl>
  )
  return (
    <div data-testid="film-plan">
      {!style && <p className="none">{t('paper.noPlanHint')}</p>}
      {rows({ style, aspect: aspectOf(format), music })}
      {ws.scenes.map((s, i) => (
        <section key={s.id} data-scene={s.id}>
          <h4>{sceneLabel(t, i, s.title)}</h4>
          {rows({ light: s.light, music: s.music })}
        </section>
      ))}
    </div>
  )
}

// What someone does in a shot, and what they feel.
export function ActingLine({ who, acting: { does, feels } }: { who: string; acting: Pick<Acting, 'does' | 'feels'> }): JSX.Element {
  return (
    <div className="acting" data-testid="acting">
      <b>{who}</b> {does}
      {feels && <div className="feels">{feels}</div>}
    </div>
  )
}

// Everything there is in a scene, each piece with its number, and what comes or goes in it with the reason.
function Things({ pieces, t }: { pieces: Piece[]; t: Translate }): JSX.Element {
  return (
    <div className="acting" data-testid="things">
      <b>{t('file.things', { count: pieces.length })}</b>{' '}
      {grouped(pieces)
        .map(([p, ...more]) => {
          const when = [p!.from > 1 && t('file.thingFrom', { n: p!.from }), p!.until < Infinity && t('file.thingUntil', { n: p!.until }), p!.why].filter(
            Boolean,
          )
          return `${[p!, ...more].map((x) => x.no).join('/')} ${p!.name}${when.length > 0 ? ` (${when.join(' · ')})` : ''}`
        })
        .join(' · ')}
    </div>
  )
}

function Shots({ ws, t }: { ws: Workspace; t: Translate }): JSX.Element {
  const things = piecesOf(
    ws.scenes.map((s) => ({
      title: s.title,
      place: s.set?.name ?? '',
      shots: plannedShots(s.summary).shots.length,
      comes: s.comes ?? [],
      goes: s.goes ?? [],
    })),
    ws.project.stands ?? [],
    ws.project.numbers ?? [],
  )
  return (
    <>
      {ws.scenes.map((s, i) => {
        const { about, shots } = plannedShots(s.summary)
        return (
          <section key={s.id} data-scene={s.id}>
            <h4>{sceneLabel(t, i, s.title)}</h4>
            {about && <div>{about}</div>}
            {things[i] && <Things pieces={things[i]} t={t} />}
            {s.states?.map((x) => (
              <div key={x.name + x.state} className="acting" data-testid="state">
                <b>{x.name}</b> {x.state}
                {x.shots && ` (${x.shots.map((n) => t('file.shot', { n })).join(' · ')})`}
                <div className="feels">{t('file.stateHint', { changes: x.changes, stays: x.stays })}</div>
              </div>
            ))}
            <ol>
              {shots.map((shot, n) => (
                <li key={n}>
                  {shot}
                  {s.acting
                    ?.filter((a) => a.shot === n + 1)
                    .map((a) => (
                      <ActingLine key={a.name} who={a.name} acting={a} />
                    ))}
                </li>
              ))}
            </ol>
          </section>
        )
      })}
    </>
  )
}

// A text is shown as it is; any other file opens in the program the system picks. `since`: read again when this changes.
function Original({ root, path, since, t }: { root: string; path: string; since: unknown; t: Translate }): JSX.Element {
  const readable = /\.(txt|md|markdown)$/i.test(path)
  const [text, setText] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    if (!readable) return
    let gone = false
    bridge.readProjectFile(root, path).then(
      (bytes) => gone || (setText(decodeText(bytes)), setProblem(null)),
      () => gone || (setText(null), setProblem('link.missing')),
    )
    return () => {
      gone = true
    }
  }, [root, path, since])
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
export function ScriptView({
  ws,
  paper,
  shown,
  onPaper,
  dispatch,
  t,
  onClose,
  onAnnotate,
}: {
  ws: Workspace
  paper: Paper
  shown: ReadonlySet<string>
  onPaper(paper: Paper): void
  dispatch(a: WorkspaceAction): void
  t: Translate
  onClose(): void
  onAnnotate(note: TextNote, at: { x: number; y: number }): void
}): JSX.Element {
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
          <ScriptDocument script={ws.script} onAnnotate={onAnnotate} marks={marks} shown={shown} t={t} />
        ) : (
          <Notable className="paper-page" key={paper} marks={marks} shown={shown} onAnnotate={onAnnotate} t={t}>
            {paper === 'original' &&
              (original && ws.project.root ? (
                <Original key={original} root={ws.project.root} path={original} since={ws.tasks} t={t} />
              ) : (
                empty('paper.noOriginalHint')
              ))}
            {paper === 'plan' && (style || ws.scenes.length > 0 ? <FilmPlan ws={ws} t={t} /> : empty('paper.noPlanHint'))}
            {paper === 'shots' && (ws.scenes.some((s) => plannedShots(s.summary).shots.length > 0) ? <Shots ws={ws} t={t} /> : empty('paper.noShotsHint'))}
          </Notable>
        )}
      </div>
    </>
  )
}
