import { createContext, useContext, useEffect, useState, type JSX } from 'react'
import { timeFormat } from '../app/time-format.js'
import { isCheck, madeOf, mediaOf, type LinkedFile, type MadeFile, type OwnRecord } from '../../../shared/made-files.js'
import type { Agent } from '../../../shared/workspace/records.js'
import { fileOf } from '../../../shared/workspace/pictures.js'
import { sceneLabel, type Translate } from '../i18n.js'
import { madeName } from '../app/made-name.js'
import { byTemplate } from '../app/crew.js'
import type { Workspace } from '../app/workspace.js'
import { FILE_ICON } from '../app/files.js'
import { bridge } from '../bridge.js'

// Shows a file of the project in the window, where notes can be made on it, or the place that shows one of ForeLens's own
// records; null where there is no project.
export const FileOpening = createContext<((file: LinkedFile | OwnRecord) => void) | null>(null)

// Opens a link: a picture, video, sound or text of the project in ForeLens, anything else outside. With it, why the last
// one did not open.
export function useOpenLink(): [string | null, (href: string, title?: string) => void] {
  const openFile = useContext(FileOpening)
  const [problem, setProblem] = useState<string | null>(null)
  const open = (href: string, title?: string): void =>
    void bridge.openLink(href, openFile !== null).then((said) => {
      setProblem(typeof said === 'string' ? said : null)
      if (said && typeof said !== 'string') openFile?.('path' in said && title ? { ...said, title } : said)
    })
  return [problem, open]
}

// What stands in the project's folder, read again every other second while it is on show, so it is there as soon as it is
// written; null until it is read. `load` is one of the bridge's own functions, which stay the same.
export function useFromFolder<T>(root: string | null, load: (root: string) => Promise<T[]>): T[] | null {
  const [files, setFiles] = useState<T[] | null>(null)
  useEffect(() => {
    if (!root) return
    let shown = ''
    let gone = false
    const read = async (): Promise<void> => {
      const next = await load(root)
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
  }, [root, load])
  return root ? files : NOTHING
}
const NOTHING: never[] = []
export const useProjectFiles = (root: string | null): MadeFile[] | null => useFromFolder(root, bridge.madeFiles)

// What one agent made for the user to look at; what it took to check its own work is left out. A file nobody is on record for is the filming agent's, whose work making things is.
export function useMadeFiles(ws: Workspace, agent: Agent): MadeFile[] | null {
  const files = useProjectFiles(ws.project.root)
  const filming = byTemplate(ws, 'filming')?.id
  const library = new Set(ws.assets.flatMap((a) => (a.url?.startsWith('forelens-file:') ? [fileOf(a.url).normalize()] : [])))
  return (
    files && files.filter((f) => (!isCheck(f.path) || library.has(f.path.normalize())) && (ws.agents.some((a) => a.id === f.by) ? f.by : filming) === agent.id)
  )
}

// One file in a list: how it looks, what it is called and when it was made (`at` 0: not known).
export function MadeRow({ file, title, about, onOpen }: { file: MadeFile; title: string; about: string; onOpen(): void }): JSX.Element {
  const media = mediaOf(file.path) ?? 'file'
  const Icon = FILE_ICON[media]
  // Written over, a file has the same address: the time makes the window read it again.
  const src = file.at ? `${file.url}?at=${file.at}` : file.url
  return (
    <button className="made-row" title={file.path} onClick={onOpen}>
      <span className="file-thumb">
        {media === 'image' ? (
          <img src={src} loading="lazy" alt="" />
        ) : media === 'video' ? (
          <>
            <video src={src} preload="metadata" muted />
            <span className="file-thumb-kind">
              <Icon />
            </span>
          </>
        ) : (
          <Icon />
        )}
      </span>
      <span className="made-words">
        <span className="made-title">
          <span className="made-line">{title}</span>
          {file.at > 0 && (
            <span className="at" data-testid="made-time">
              {timeFormat().format(file.at)}
            </span>
          )}
        </span>
        <span className="hint made-line">{about}</span>
      </span>
    </button>
  )
}

export function MadeFiles({ files, ws, t }: { files: MadeFile[]; ws: Workspace; t: Translate }): JSX.Element {
  const openFile = useContext(FileOpening)
  const aboutOf = (f: MadeFile): string => {
    const n = ws.scenes.findIndex((s) => s.id === madeOf(f.path).scene)
    return [t(`made.${mediaOf(f.path) ?? 'page'}`), n >= 0 && sceneLabel(t, n, ws.scenes[n]!.title)].filter(Boolean).join(' · ')
  }
  const look = (f: MadeFile): void => {
    if (mediaOf(f.path) === 'model') void bridge.openLink(encodeURIComponent(f.path))
    else openFile?.({ path: f.path })
  }
  return (
    <section className="output-section" data-testid="made-files">
      <h4>{t('made.title', { count: files.length })}</h4>
      <div className="made-list">
        {files.map((f) => (
          <MadeRow key={f.path} file={f} title={madeName(t, f.path)} about={aboutOf(f)} onOpen={() => look(f)} />
        ))}
      </div>
    </section>
  )
}
