import { useEffect, useState, type JSX } from 'react'
import { madeOf, mediaOf, type MadeFile } from '../../../shared/made-files.js'
import type { Agent } from '../../../shared/workspace/records.js'
import { sceneLabel, type Translate } from '../i18n.js'
import { byTemplate, type Workspace } from '../app/workspace.js'
import { FILE_ICON } from '../app/files.js'
import { bridge } from '../bridge.js'
import { Dialog } from '../dialogs/Dialog.js'

// What the agent made in the project, read from the folder again every other second while it is on show, so a file is
// there as soon as it is written. A file nobody is on record for is the filming agent's, whose work making things is.
export function useMadeFiles(ws: Workspace, agent: Agent): MadeFile[] | null {
  const { root } = ws.project
  const [files, setFiles] = useState<MadeFile[] | null>(null)
  useEffect(() => {
    if (!root) return
    let shown = ''
    let gone = false
    const read = async (): Promise<void> => {
      const next = await bridge.madeFiles(root)
      if (gone || JSON.stringify(next) === shown) return
      shown = JSON.stringify(next)
      setFiles(next)
    }
    void read()
    const timer = setInterval(() => void read(), 2000)
    return () => {
      gone = true
      clearInterval(timer)
    }
  }, [root])
  if (!root) return []
  const filming = byTemplate(ws, 'filming')?.id
  return files && files.filter((f) => (ws.agents.some((a) => a.id === f.by) ? f.by : filming) === agent.id)
}

export function MadeFiles({ files, ws, t, openAsset }: { files: MadeFile[]; ws: Workspace; t: Translate; openAsset(assetId: string): void }): JSX.Element {
  const [open, setOpen] = useState<string | null>(null)
  const time = new Intl.DateTimeFormat(document.documentElement.lang, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  const nameOf = (f: MadeFile): string => {
    const { kind, title } = madeOf(f.path)
    return kind === mediaOf(f.path) ? title! : [t(`made.${kind}`), title].filter(Boolean).join(' · ')
  }
  const aboutOf = (f: MadeFile): string => {
    const { kind, scene } = madeOf(f.path)
    const n = ws.scenes.findIndex((s) => s.id === scene)
    return [kind === mediaOf(f.path) && t(`made.${kind}`), n >= 0 && sceneLabel(t, n, ws.scenes[n]!.title), time.format(f.at)].filter(Boolean).join(' · ')
  }
  // Written over, a file has the same address: the time makes the window read it again.
  const src = (f: MadeFile): string => `${f.url}?at=${f.at}`
  const look = (f: MadeFile): void => {
    const asset = ws.assets.find((a) => a.url === f.url)
    if (asset) openAsset(asset.id)
    else if (mediaOf(f.path) === 'model') void bridge.openLink(encodeURIComponent(f.path))
    else setOpen(f.path)
  }
  const shown = files.find((f) => f.path === open)
  return (
    <section className="output-section" data-testid="made-files">
      <h4>{t('made.title', { count: files.length })}</h4>
      <div className="made-list">
        {files.map((f) => {
          const media = mediaOf(f.path)!
          const Icon = FILE_ICON[media]
          return (
            <button key={f.path} className="made-row" title={f.path} onClick={() => look(f)}>
              <span className="file-thumb">{media === 'image' ? <img src={src(f)} loading="lazy" alt="" /> : media === 'video' ? <video src={src(f)} preload="metadata" muted /> : <Icon />}</span>
              <span className="made-words">
                <span>{nameOf(f)}</span>
                <span className="hint">{aboutOf(f)}</span>
              </span>
            </button>
          )
        })}
      </div>
      {shown && (
        <Dialog title={nameOf(shown)} testId="made-dialog" className="picture-dialog" onClose={() => setOpen(null)} footer={<button onClick={() => setOpen(null)}>{t('dialog.close')}</button>}>
          <div className="picture made-picture">
            {mediaOf(shown.path) === 'image' ? <img src={src(shown)} alt="" /> : mediaOf(shown.path) === 'video' ? <video src={src(shown)} controls /> : <audio src={src(shown)} controls />}
          </div>
        </Dialog>
      )}
    </section>
  )
}
