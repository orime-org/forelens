import type { JSX } from 'react'
import { X } from 'lucide-react'
import { sceneLabel, type Translate } from '../i18n.js'
import { activeJob, byTemplate, missingReferences, nameOf, nextVersion, type Workspace, type WorkspaceAction } from '../app/workspace.js'
import { sceneBundle } from '../app/media.js'
import { problemText } from '../../../shared/physics-text.js'
import type { Checked } from '../app/physics.js'
import { physicsEntries, type PhysicsMark } from '../app/physics-marks.js'
import { anchorOf, type Anchor } from '../dialogs/pointed-dialog.js'
import { SAMPLE_ESTIMATES } from '../sample/project.js'
import type { IntentOperation } from '../../../shared/operations.js'
import { ActionList } from './ActionList.js'

interface Props {
  ws: Workspace
  dispatch(action: WorkspaceAction): void
  sceneId: string
  t: Translate
  onClose(): void
  onAssets(): void
  // The physics check of this scene, not there until the first answer comes; one person's or thing's when asked for.
  physics: Checked | undefined
  inspected: string | null
  onInspect(entityId: string | null): void
  onProblem(mark: PhysicsMark, at: Anchor): void
  onEditAction(op: IntentOperation): void
}

// Before money is spent: what this scene needs, why, where each part comes from, the prompts, the model and the
// estimate, with trial and delivery counted apart (product doc 1.8, F409).
export function InspectorDrawer({ ws, dispatch, sceneId, t, onClose, onAssets, physics, inspected, onInspect, onProblem, onEditAction }: Props): JSX.Element {
  const index = ws.scenes.findIndex((s) => s.id === sceneId)
  const scene = ws.scenes[index]!
  const bundle = sceneBundle(ws, sceneId)
  const usd = (n: number): string => t('money.usd', { amount: n.toFixed(2) })
  // The sample's prices are made up; in a real project the agent's card says what a generation costs before anything is spent.
  const sample = ws.project.source === 'sample'
  const price = (n: number): string => (sample ? ` · ${usd(n)}` : '')
  const { sheets, missing } = missingReferences(ws, sceneId)
  const waiting = missing.filter((a) => a.step === 'awaiting_confirm')
  const generating = missing.some((a) => a.step === 'generating')
  const location = ws.assets.filter((a) => a.kind === 'location' && a.source !== 'needed' && a.owner === scene.set?.id)
  const previous = index > 0 ? ws.scenes[index - 1] : null
  const job = activeJob(ws, { kind: 'scene', sceneId })
  const musicJob = activeJob(ws, { kind: 'music' })
  const seconds = bundle ? bundle.scene.lengthFrames / bundle.fps : 0
  const sceneCost = seconds * SAMPLE_ESTIMATES.videoPerSecondUsd
  const musicReady = ws.generations.some((g) => g.target.kind === 'music' && g.status === 'ready')
  const aigc = byTemplate(ws, 'filming')
  const aigcText = (key: string): string => (aigc ? ws.outputs[aigc.id] : undefined)?.find((s) => s.key === key)?.parts.find((p) => p.kind === 'text')?.text ?? t('inspector.noPrompt')
  const confirm = (mode: 'trial' | 'delivery'): void => {
    dispatch({ type: 'confirmGeneration', target: { kind: 'scene', sceneId }, mode, costUsd: mode === 'trial' ? sceneCost * SAMPLE_ESTIMATES.trialShare : sceneCost })
    onClose()
  }
  const ownerName = (id: string | null): string => (id ? nameOf(ws, id) : '')
  const found = (physics && 'report' in physics ? physicsEntries(physics.report) : []).filter(({ mark }) => !inspected || mark.entityId === inspected)
  return (
    <aside className="drawer" data-testid="inspector-drawer">
      <div className="drawer-head">
        <h3>{t('inspector.heading', { scene: sceneLabel(t, index, scene.title) })}</h3>
        <button className="icon-button" data-testid="inspector-close" title={t('dialog.close')} onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="drawer-body">
        <section data-testid="inspector-physics">
          <h4>{inspected ? t('physics.headingOne', { name: nameOf(ws, inspected) }) : t('physics.heading')}</h4>
          {physics && 'failed' in physics && <p className="status-error">{t('physics.failed', { reason: physics.failed })}</p>}
          {physics && 'report' in physics && found.length === 0 && <p className="hint">{t('physics.none')}</p>}
          <ul className="problem-list">
            {found.map(({ mark, problem }) => (
              <li key={problem ? `${problem.entityId}-${problem.detail}-${problem.otherId ?? ''}-${problem.startFrame}` : mark.stale!.id}>
                <button data-testid="problem-item" onClick={(e) => onProblem(mark, anchorOf(e.currentTarget))}>
                  <span>
                    <span className={`problem-dot${!problem || problem.waiver ? ' kept' : ''}`} />
                    {inspected ? '' : `${nameOf(ws, mark.entityId)} · `}
                    {problem ? t(`physics.rule.${problem.detail}`) : t('physics.reason.stale')}
                  </span>
                  <span className="hint">
                    {t('physics.frames', { from: mark.startFrame, to: mark.endFrame })}
                    {problem && ` · ${problemText(problem, bundle!.names, t).found}`}
                  </span>
                  {(problem?.waiver ?? mark.stale) && (
                    <span className="hint">
                      {t('physics.label.reason')} · {(problem?.waiver ?? mark.stale)!.reason}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          {inspected && (
            <button data-testid="physics-all" onClick={() => onInspect(null)}>
              {t('physics.showAll')}
            </button>
          )}
        </section>
        {inspected && bundle && (
          <section data-testid="inspector-actions">
            <h4>{t('action.heading', { name: nameOf(ws, inspected) })}</h4>
            <ActionList bundle={bundle} entityId={inspected} t={t} onEdit={onEditAction} onPath={(opId) => dispatch({ type: 'setUi', ui: { pathOpId: opId, look: 'preview', preview: { kind: 'free' } } })} />
          </section>
        )}
        <section data-testid="inspector-references">
          <h4>{t('inspector.stepReferences')}</h4>
          {missing.length === 0 ? (
            <p className="row-actions">
              <span className="chip chip-ok">{t('inspector.allReferences')}</span>
              <button onClick={onAssets}>{t('notification.look')}</button>
            </p>
          ) : (
            <>
              {missing.map((a) => (
                <div key={a.id} className="inspector-item">
                  <span className="chip chip-warn">{ownerName(a.owner)}</span> <span className="hint">{t(`asset.step.${a.step}`)}</span>
                  {a.prompt && <p className="hint">{a.prompt}</p>}
                </div>
              ))}
              <p className="row-actions">
                <button className="primary" disabled={waiting.length === 0} data-testid="confirm-references" onClick={() => dispatch({ type: 'confirmReferences', costUsd: waiting.length * SAMPLE_ESTIMATES.imageUsd })}>
                  {generating && waiting.length === 0 ? t('inspector.generating') : t('inspector.confirmReferences', { count: waiting.length })}
                </button>
                {sample && <span className="hint"> {t('inspector.about', { amount: usd(waiting.length * SAMPLE_ESTIMATES.imageUsd) })}</span>}
              </p>
            </>
          )}
        </section>
        <section data-testid="inspector-video">
          <h4>{t('inspector.stepVideo', { scene: scene.title })}</h4>
          <ul className="material-list">
            {[
              ...(previous ? [[t('inspector.previousScene', { scene: previous.title }), t('inspector.why.previous'), t('inspector.from.previous')]] : []),
              ...sheets.map((a) => [t('inspector.sheet', { name: ownerName(a.owner) }), t('inspector.why.sheet'), a.source === 'needed' ? t(`asset.step.${a.step}`) : t('inspector.from.library')]),
              ...(location.length > 0 ? [[t('inspector.locationImages', { count: location.length }), t('inspector.why.location'), t('inspector.from.library')]] : []),
              [t('inspector.whiteModel'), t('inspector.why.whiteModel'), t('inspector.from.techDirector')],
            ].map(([material, why, from]) => (
              <li key={material}>
                <b>{material}</b>
                <span className="hint">
                  {why} · {from}
                </span>
              </li>
            ))}
          </ul>
          <h4>{t('inspector.videoPrompt')}</h4>
          <p>{aigcText('videoPrompt')}</p>
          <h4>{t('inspector.soundPrompt')}</h4>
          <p>{aigcText('soundPrompt')}</p>
          <p className="row-actions">
            <span className="chip">Seedance 2.5</span>
            <span className="chip">{t('inspector.duration', { seconds: seconds.toFixed(0) })}</span>
            {ws.project.style && <span className="chip">{ws.project.style}</span>}
          </p>
          {missing.length > 0 && <p className="hint">{t('inspector.referencesFirst')}</p>}
          <p className="row-actions">
            <button data-testid="confirm-trial" disabled={missing.length > 0 || !!job} onClick={() => confirm('trial')}>
              {t('inspector.confirmTrial')}{price(sceneCost * SAMPLE_ESTIMATES.trialShare)}
            </button>
            <button className="primary" data-testid="confirm-delivery" disabled={missing.length > 0 || !!job} onClick={() => confirm('delivery')}>
              {job ? t('inspector.generating') : t('inspector.confirmScene', { version: nextVersion(ws, { kind: 'scene', sceneId }) })}{price(sceneCost)}
            </button>
          </p>
        </section>
        <section data-testid="inspector-music">
          <h4>{t('inspector.music')}</h4>
          <p>{aigcText('musicPrompt')}</p>
          {musicReady && !musicJob ? (
            <span className="chip chip-ok">{t('inspector.musicReady')}</span>
          ) : (
            <button data-testid="confirm-music" disabled={!!musicJob} onClick={() => dispatch({ type: 'confirmGeneration', target: { kind: 'music' }, mode: 'delivery', costUsd: SAMPLE_ESTIMATES.musicUsd })}>
              {musicJob ? t(`generation.status.${musicJob.status}`, { version: musicJob.version }) : t('inspector.confirmMusic')}{price(SAMPLE_ESTIMATES.musicUsd)}
            </button>
          )}
        </section>
        {sample && (
          <footer className="drawer-foot" data-testid="inspector-spent">
            {t('inspector.spent', { trial: usd(ws.spentUsd.trial), delivery: usd(ws.spentUsd.delivery) })}
          </footer>
        )}
      </div>
    </aside>
  )
}
