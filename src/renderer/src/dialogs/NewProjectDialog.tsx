import { useEffect, useState, type JSX } from 'react'
import { bridge, type AppSettings } from '../bridge.js'
import type { Translate } from '../i18n.js'
import { Dialog } from './Dialog.js'
import { WorkerCards } from './SettingsDialog.js'

export interface NewProjectChoice {
  folder: string
  worker: NonNullable<AppSettings['worker']>
}

interface Props {
  t: Translate
  onCancel(): void
  onCreate(choice: NewProjectChoice): void
}

// Opened by Start on the home page. Each project is a folder of its own, so the user picks (or makes) an empty folder
// for it every time, and picks who does its work; the gateway key is asked for until one is saved. Create stays off
// until each is filled in.
export function NewProjectDialog({ t, onCancel, onCreate }: Props): JSX.Element {
  const [folder, setFolder] = useState<{ path: string; problem: 'notEmpty' | 'alreadyProject' | null } | null>(null)
  const [worker, setWorker] = useState<AppSettings['worker']>(null)
  const [keySaved, setKeySaved] = useState<boolean | null>(null)
  const [changingKey, setChangingKey] = useState(false)
  const [key, setKey] = useState('')
  const [keyError, setKeyError] = useState<string | null>(null)
  useEffect(() => {
    void bridge.hasGatewayKey().then(setKeySaved)
    // The choice made at first run (or in Settings) comes preselected; the user can still pick another per project.
    void bridge.getSettings().then((s) => setWorker((w) => w ?? s.worker))
  }, [])
  const askKey = keySaved === false || changingKey
  const ready = folder !== null && folder.problem === null && worker !== null && keySaved !== null && (!askKey || key.trim() !== '')
  const create = async (): Promise<void> => {
    if (!folder || !worker) return
    if (askKey) {
      try {
        await bridge.setGatewayKey(key.trim())
      } catch (error: unknown) {
        setKeyError(error instanceof Error ? error.message : String(error))
        return
      }
    }
    onCreate({ folder: folder.path, worker })
  }
  const footer = (
    <>
      <button data-testid="new-project-cancel" onClick={onCancel}>
        {t('dialog.cancel')}
      </button>
      <button className="primary" data-testid="new-project-create" disabled={!ready} onClick={() => void create()}>
        {t('newProject.create')}
      </button>
    </>
  )
  return (
    <Dialog title={t('newProject.title')} testId="new-project-panel" className="settings-dialog" onClose={onCancel} footer={footer}>
      <section className="field">
        <h3>{t('newProject.folder')}</h3>
        <div className="row-actions">
          <code className="path" data-testid="new-project-dir" title={folder?.path ?? ''}>
            {folder?.path ?? t('newProject.noDir')}
          </code>
          <button data-testid="new-project-dir-pick" onClick={() => void bridge.pickProjectFolder().then((picked) => picked && setFolder(picked))}>
            {t('newProject.pickDir')}
          </button>
        </div>
        <span className={`hint${folder?.problem ? ' error' : ''}`} data-testid="new-project-dir-hint">
          {folder?.problem ? t(`newProject.dir.${folder.problem}`) : t('newProject.dir.hint')}
        </span>
      </section>
      <section className="field">
        <h3>{t('setup.worker')}</h3>
        <WorkerCards t={t} worker={worker} onPick={setWorker} />
      </section>
      <section className="field">
        <h3>{t('setup.gatewayKey')}</h3>
        {askKey ? (
          <input data-testid="new-project-gateway-key" type="password" value={key} onChange={(e) => setKey(e.target.value)} />
        ) : (
          <div className="row-actions">
            <span className="hint" data-testid="new-project-gateway-saved">
              {keySaved === null ? t('setup.state.checking') : t('newProject.gatewayKey.saved')}
            </span>
            {keySaved && (
              <button data-testid="new-project-gateway-change" onClick={() => setChangingKey(true)}>
                {t('newProject.gatewayKey.change')}
              </button>
            )}
          </div>
        )}
        <span className={`hint${keyError ? ' error' : ''}`}>{keyError ?? t('newProject.gatewayKey.hint')}</span>
      </section>
    </Dialog>
  )
}
