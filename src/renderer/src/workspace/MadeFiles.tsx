import { createContext, useContext, useEffect, useState, type JSX } from 'react'
import { timeFormat } from '../app/time-format.js'
import { madeOf, mediaOf, type LinkedFile, type MadeFile, type OwnRecord } from '../../../shared/made-files.js'
import type { Agent } from '../../../shared/workspace/records.js'
import { sceneLabel, type Translate } from '../i18n.js'
import { byTemplate, type Workspace } from '../app/workspace.js'
import { FILE_ICON } from '../app/files.js'
import { bridge } from '../bridge.js'

// Shows a file of the project in the window, where notes can be made on it, or the place that shows one of ForeLens's own
// records; null where there is no project.
export const FileOpening = createContext<((file: LinkedFile | OwnRecord) => void) | null>(null)

// Opens a link: a picture, video, sound or text of the project in ForeLens, anything else outside. With it, why the last
// one did not open.
export function useOpenLink(): [string | null, (href: string) => void] {
  const openFile = useContext(FileOpening)
  const [problem, setProblem] = useState<string | null>(null)
  const open = (href: string): void =>
    void bridge.openLink(href, openFile !== null).then((said) => {
      setProblem(typeof said === 'string' ? said : null)
      if (said && typeof said !== 'string') openFile?.(said)
    })
  return [problem, open]
}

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

// What a file is called on screen.
export function madeName(t: Translate, path: string): string {
  if (!mediaOf(path)) return path.slice(path.lastIndexOf('/') + 1)
  const { kind, title } = madeOf(path)
  return kind === mediaOf(path) ? title! : [t(`made.${kind}`), title].filter(Boolean).join(' · ')
}

export function MadeFiles({ files, ws, t }: { files: MadeFile[]; ws: Workspace; t: Translate }): JSX.Element {
  const openFile = useContext(FileOpening)
  const time = timeFormat()
  const aboutOf = (f: MadeFile): string => {
    const n = ws.scenes.findIndex((s) => s.id === madeOf(f.path).scene)
    return [t(`made.${mediaOf(f.path)!}`), n >= 0 && sceneLabel(t, n, ws.scenes[n]!.title)].filter(Boolean).join(' · ')
  }
  // Written over, a file has the same address: the time makes the window read it again.
  const src = (f: MadeFile): string => `${f.url}?at=${f.at}`
  const look = (f: MadeFile): void => {
    if (mediaOf(f.path) === 'model') void bridge.openLink(encodeURIComponent(f.path))
    else openFile?.({ path: f.path })
  }
  return (
    <section className="output-section" data-testid="made-files">
      <h4>{t('made.title', { count: files.length })}</h4>
      <div className="made-list">
        {files.map((f) => {
          const media = mediaOf(f.path)!
          const Icon = FILE_ICON[media]
          return (
            <button key={f.path} className="made-row" title={f.path} onClick={() => look(f)}>
              <span className="file-thumb">{media === 'image' ? <img src={src(f)} loading="lazy" alt="" /> : media === 'video' ? <><video src={src(f)} preload="metadata" muted /><span className="file-thumb-kind"><Icon /></span></> : <Icon />}</span>
              <span className="made-words">
                <span className="made-title">
                  <span className="made-line">{madeName(t, f.path)}</span>
                  <span className="at" data-testid="made-time">{time.format(f.at)}</span>
                </span>
                <span className="hint made-line">{aboutOf(f)}</span>
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
