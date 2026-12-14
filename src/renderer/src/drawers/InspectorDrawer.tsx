import type { JSX } from 'react'
import type { Translate } from '../i18n.js'
import { activeJob, missingReferences, nameOf, nextVersion, type Workspace, type WorkspaceAction } from '../app/workspace.js'
import { sceneBundle } from '../app/media.js'
import { SAMPLE_ESTIMATES } from '../sample/project.js'

interface Props {
  ws: Workspace
  dispatch(action: WorkspaceAction): void
  sceneId: string
  t: Translate
  onClose(): void
  onAssets(): void
}

// Before money is spent: what this scene needs, why, where each part comes from, the prompts, the model and the
// estimate, with trial and delivery counted apart (product doc 1.8, F409).
export function InspectorDrawer({ ws, dispatch, sceneId, t, onClose, onAssets }: Props): JSX.Element {
  const index = ws.scenes.findIndex((s) => s.id === sceneId)
  const scene = ws.scenes[index]!
  const bundle = sceneBundle(ws, sceneId)
  const usd = (n: number): string => t('money.usd', { amount: n.toFixed(2) })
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
  const aigc = ws.agents.find((a) => a.template === 'aigc')
  const aigcText = (key: string): string => (aigc ? ws.outputs[aigc.id] : undefined)?.find((s) => s.key === key)?.parts.find((p) => p.kind === 'text')?.text ?? t('inspector.noPrompt')
  const allowanceLeft = Math.max(0, ws.project.settings.trialAllowanceUsd - ws.spentUsd.trial)
  const confirm = (mode: 'trial' | 'delivery'): void => {
    dispatch({ type: 'confirmGeneration', target: { kind: 'scene', sceneId }, mode, costUsd: mode === 'trial' ? sceneCost * SAMPLE_ESTIMATES.trialShare : sceneCost })
    onClose()
  }
  const ownerName = (id: string | null): string => (id ? nameOf(ws, id) : '')
  return (
    <aside className="drawer" data-testid="inspector-drawer">
      <div className="drawer-head">
        <h3>{t('inspector.heading', { scene: t('scene.chip', { n: index + 1, title: scene.title }) })}</h3>
        <button onClick={onClose}>{t('dialog.close')}</button>
      </div>
      <section data-testid="inspector-references">
        <h4>{t('inspector.stepReferences')}</h4>
        {missing.length === 0 ? (
          <p>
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
            <p>
              <button className="primary" disabled={waiting.length === 0} data-testid="confirm-references" onClick={() => dispatch({ type: 'confirmReferences', costUsd: waiting.length * SAMPLE_ESTIMATES.imageUsd })}>
                {generating && waiting.length === 0 ? t('inspector.generating') : t('inspector.confirmReferences', { count: waiting.length })}
              </button>
              <span className="hint"> {t('inspector.about', { amount: usd(waiting.length * SAMPLE_ESTIMATES.imageUsd) })}</span>
            </p>
          </>
        )}
      </section>
      <section data-testid="inspector-video">
        <h4>{t('inspector.stepVideo', { scene: scene.title })}</h4>
        <table>
          <thead>
            <tr>
              <th>{t('inspector.material')}</th>
              <th>{t('inspector.why')}</th>
              <th>{t('inspector.from')}</th>
            </tr>
          </thead>
          <tbody>
            {previous && (
              <tr>
                <td>{t('inspector.previousScene', { scene: previous.title })}</td>
                <td>{t('inspector.why.previous')}</td>
                <td>{t('inspector.from.previous')}</td>
              </tr>
            )}
            {sheets.map((a) => (
              <tr key={a.id}>
                <td>{t('inspector.sheet', { name: ownerName(a.owner) })}</td>
                <td>{t('inspector.why.sheet')}</td>
                <td>{a.source === 'needed' ? t(`asset.step.${a.step}`) : t('inspector.from.library')}</td>
              </tr>
            ))}
            {location.length > 0 && (
              <tr>
                <td>{t('inspector.locationImages', { count: location.length })}</td>
                <td>{t('inspector.why.location')}</td>
                <td>{t('inspector.from.library')}</td>
              </tr>
            )}
            <tr>
              <td>{t('inspector.whiteModel')}</td>
              <td>{t('inspector.why.whiteModel')}</td>
              <td>{t('inspector.from.techDirector')}</td>
            </tr>
          </tbody>
        </table>
        <h4>{t('inspector.videoPrompt')}</h4>
        <p>{aigcText('videoPrompt')}</p>
        <h4>{t('inspector.soundPrompt')}</h4>
        <p>{aigcText('soundPrompt')}</p>
        <p>
          <span className="chip">Seedance 2.5</span>
          <span className="chip">{t('inspector.duration', { seconds: seconds.toFixed(0) })}</span>
          {ws.project.style && <span className="chip">{ws.project.style}</span>}
        </p>
        {missing.length > 0 && <p className="hint">{t('inspector.referencesFirst')}</p>}
        <p className="row-actions">
          <button data-testid="confirm-trial" disabled={missing.length > 0 || !!job} onClick={() => confirm('trial')}>
            {t('inspector.confirmTrial')} · {usd(sceneCost * SAMPLE_ESTIMATES.trialShare)}
          </button>
          <button className="primary" data-testid="confirm-delivery" disabled={missing.length > 0 || !!job} onClick={() => confirm('delivery')}>
            {job ? t('inspector.generating') : t('inspector.confirmScene', { scene: scene.title, version: nextVersion(ws, { kind: 'scene', sceneId }) })} · {usd(sceneCost)}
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
            {musicJob ? t(`generation.status.${musicJob.status}`, { version: musicJob.version }) : t('inspector.confirmMusic')} · {usd(SAMPLE_ESTIMATES.musicUsd)}
          </button>
        )}
      </section>
      <footer className="drawer-foot" data-testid="inspector-spent">
        {t('inspector.spent', { trial: usd(ws.spentUsd.trial), delivery: usd(ws.spentUsd.delivery), left: usd(allowanceLeft) })}
      </footer>
    </aside>
  )
}
