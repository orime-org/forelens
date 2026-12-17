import { useState, type JSX } from 'react'
import { bridge, type AppSettings } from '../bridge.js'
import type { Translate } from '../i18n.js'
import { Dialog } from './Dialog.js'
import { WorkerCards } from './SettingsDialog.js'

interface Props {
  t: Translate
  settings: AppSettings
  gatewayKey: string
  // Asked only when it is not set yet: who does the work, and the gateway key that generation needs later.
  askWorker: boolean
  askGatewayKey: boolean
  onCancel(): void
  onCreate(next: AppSettings, gatewayKey: string): void
}

// Opened by Start on the home page: the user picks where the project folder goes, and the agent and gateway key when
// they are not set. Create stays off until every one of them is filled in.
export function NewProjectDialog({ t, settings, gatewayKey, askWorker, askGatewayKey, onCancel, onCreate }: Props): JSX.Element {
  const [dir, setDir] = useState(settings.projectsDirChosen ? settings.projectsDir : null)
  const [worker, setWorker] = useState(askWorker ? null : settings.worker)
  const [key, setKey] = useState(gatewayKey)
  const ready = dir !== null && worker !== null && key.trim() !== ''
  const footer = (
    <>
      <button data-testid="new-project-cancel" onClick={onCancel}>
        {t('dialog.cancel')}
      </button>
      <button className="primary" data-testid="new-project-create" disabled={!ready} onClick={() => onCreate({ ...settings, worker, projectsDir: dir, projectsDirChosen: true }, key.trim())}>
        {t('newProject.create')}
      </button>
    </>
  )
  return (
    <Dialog title={t('newProject.title')} testId="new-project-panel" className="settings-dialog" onClose={onCancel} footer={footer}>
      <section className="field">
        <h3>{t('setup.projectsDir')}</h3>
        <div className="row-actions">
          <code className="path" data-testid="new-project-dir" title={dir ?? ''}>
            {dir ?? t('newProject.noDir')}
          </code>
          <button data-testid="new-project-dir-pick" onClick={() => void bridge.pickProjectsDir().then((picked) => picked && setDir(picked))}>
            {t('newProject.pickDir')}
          </button>
        </div>
      </section>
      {askWorker && (
        <section className="field">
          <h3>{t('setup.worker')}</h3>
          <WorkerCards t={t} worker={worker} onPick={setWorker} />
        </section>
      )}
      {askGatewayKey && (
        <label className="field">
          <h3>{t('setup.gatewayKey')}</h3>
          <input data-testid="new-project-gateway-key" type="password" value={key} onChange={(e) => setKey(e.target.value)} />
          <span className="hint">{t('newProject.gatewayKey.hint')}</span>
        </label>
      )}
    </Dialog>
  )
}
