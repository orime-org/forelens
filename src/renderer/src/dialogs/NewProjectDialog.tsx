import { useEffect, useState, type JSX } from 'react'
import { fileName } from '../app/folder.js'
import { bridge, type AppSettings } from '../bridge.js'
import type { Translate } from '../i18n.js'
import { Dialog } from './Dialog.js'
import { GatewayKeyField } from './GatewayKeyField.js'
import { WorkerPicker } from './WorkerPicker.js'

export interface NewProjectChoice {
  folder: string
  name: string
  worker: string
}

interface Props {
  t: Translate
  onCancel(): void
  onCreate(choice: NewProjectChoice): void
}

// Opened by Start on the home page. Each project is a folder of its own, so the user picks (or makes) an empty folder
// for it every time, and picks who does its work; Create stays off until both are there. The gateway key is asked for
// until one is saved, and can wait until something is generated.
export function NewProjectDialog({ t, onCancel, onCreate }: Props): JSX.Element {
  const [folder, setFolder] = useState<{ path: string; problem: 'notEmpty' | 'alreadyProject' | null } | null>(null)
  // Null until the user types one: it follows the folder picked.
  const [name, setName] = useState<string | null>(null)
  const [worker, setWorker] = useState<AppSettings['worker']>(null)
  const [key, setKey] = useState('')
  const [keyError, setKeyError] = useState<string | null>(null)
  useEffect(() => {
    // The agent picked last comes preselected; the user can still pick another per project.
    void bridge.getSettings().then((s) => setWorker((w) => w ?? s.worker))
  }, [])
  const ready = folder !== null && folder.problem === null && worker !== null
  const create = async (): Promise<void> => {
    if (!folder || !worker) return
    if (key.trim() !== '') {
      try {
        await bridge.setGatewayKey(key.trim())
      } catch (error: unknown) {
        setKeyError(error instanceof Error ? error.message : String(error))
        return
      }
    }
    onCreate({ folder: folder.path, name: name ?? '', worker })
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
    <Dialog title={t('newProject.title')} testId="new-project-panel" onClose={onCancel} footer={footer}>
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
      <label className="field">
        <h3>{t('project.name')}</h3>
        <input data-testid="new-project-name" value={name ?? (folder ? fileName(folder.path) : '')} onChange={(e) => setName(e.target.value)} />
        <span className="hint">{t('project.name.hint')}</span>
      </label>
      <section className="field">
        <h3>{t('setup.worker')}</h3>
        <WorkerPicker t={t} worker={worker} onPick={setWorker} />
      </section>
      <GatewayKeyField t={t} value={key} onChange={setKey} hint={t('newProject.gatewayKey.hint')} error={keyError} />
    </Dialog>
  )
}
