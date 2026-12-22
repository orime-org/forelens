import { useEffect, useRef, useState, type JSX } from 'react'
import { Plus } from 'lucide-react'
import { attachmentsFrom, droppedFiles, FileChip } from '../app/files.js'
import type { Translate } from '../i18n.js'
import type { Workspace } from '../app/workspace.js'
import type { Attachment } from '../../../shared/workspace/records.js'
import { sampleMediaUrl } from '../sample/media.js'
import { fileName } from '../app/folder.js'
import { bridge } from '../bridge.js'

interface Props {
  t: Translate
  // The projects opened in this window, newest first, each shown as a panel the user can go back to.
  projects: Workspace[]
  currentId: string | null
  onNew(idea: string, files: Attachment[]): void
  onOpenSample(): void
  onOpen(project: Workspace): void
  // Project folders created or opened before that are not among `projects`, newest first.
  recent: string[]
  onOpenRecent(root: string): void
}

// The folder a project sits in, with the user's own folder written as ~.
const folderOf = (root: string): string => root.replace(/[\\/][^\\/]*[\\/]?$/, '').replace(/^(\/Users|\/home)\/[^/]+/, '~')

// The picture kept in the project's folder; a project without one yet shows `empty` on a plain card.
function ProjectCover({ root, empty }: { root: string | null; empty: string }): JSX.Element {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!root) return
    let made: string | null = null
    let live = true
    void bridge.loadCover(root).then((bytes) => {
      if (!live || !bytes) return
      made = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }))
      setUrl(made)
    })
    return () => {
      live = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [root])
  return <span className="project-cover">{url ? <img src={url} alt="" /> : empty}</span>
}

export function Home({ t, projects, currentId, onNew, onOpenSample, onOpen, recent, onOpenRecent }: Props): JSX.Element {
  const [idea, setIdea] = useState('')
  const [files, setFiles] = useState<Attachment[]>([])
  const [composing, setComposing] = useState(false)
  const [dragging, setDragging] = useState(false)
  // The "@" being typed before the caret, while files are attached: where it starts and what follows it.
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null)
  const [picked, setPicked] = useState(0)
  const box = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const add = (more: Attachment[]): void => setFiles((now) => [...now, ...more])
  const options = mention ? files.filter((f) => f.name.toLowerCase().includes(mention.query.toLowerCase())) : []
  const ready = idea.trim() !== '' || files.length > 0
  const create = (): void => {
    if (ready) onNew(idea.trim(), files)
  }
  const track = (value: string, caret: number): void => {
    const typed = /@([^\s@]*)$/.exec(value.slice(0, caret))
    setMention(typed && files.length > 0 ? { start: caret - typed[0].length, query: typed[1]! } : null)
    setPicked(0)
  }
  // Puts "@name " where the "@" was typed and leaves the caret after it.
  const choose = (file: Attachment): void => {
    if (!mention) return
    const caret = box.current?.selectionStart ?? idea.length
    const inserted = `@${file.name} `
    setIdea(idea.slice(0, mention.start) + inserted + idea.slice(caret))
    setMention(null)
    const at = mention.start + inserted.length
    requestAnimationFrame(() => {
      box.current?.focus()
      box.current?.setSelectionRange(at, at)
    })
  }
  return (
    <main className="home" data-testid="home">
      <h1 className="home-title">{t('home.title')}</h1>
      <div
        className={`home-new${dragging ? ' dropping' : ''}`}
        data-testid="home-new"
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          void droppedFiles(e.dataTransfer).then(add)
        }}
      >
        {files.length > 0 && (
          <div className="attachments" data-testid="home-files">
            {files.map((f) => (
              <FileChip key={f.id} file={f} onRemove={() => setFiles(files.filter((x) => x.id !== f.id))} />
            ))}
          </div>
        )}
        <textarea
          ref={box}
          data-testid="home-idea"
          value={idea}
          placeholder={t('home.placeholder')}
          onChange={(e) => {
            setIdea(e.target.value)
            track(e.target.value, e.target.selectionStart)
          }}
          onPaste={(e) => {
            const pasted = [...e.clipboardData.files]
            if (pasted.length > 0) {
              e.preventDefault()
              add(attachmentsFrom(pasted))
            }
          }}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
          onKeyDown={(e) => {
            if (composing || e.nativeEvent.isComposing) return
            if (mention && options.length > 0) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                setPicked((picked + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length)
                return
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault()
                choose(options[picked]!)
                return
              }
              if (e.key === 'Escape') {
                setMention(null)
                return
              }
            }
            // Enter creates the project; Shift+Enter starts a new line.
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              create()
            }
          }}
        />
        {mention && options.length > 0 && (
          <ul className="mention-list" data-testid="home-mentions">
            {options.map((f, i) => (
              <li key={f.id}>
                <button className={i === picked ? 'on' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(f)}>
                  <FileChip file={f} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="home-new-row">
          <span className="home-new-start">
            <button className="icon-button" data-testid="home-add-file" title={t('chat.addFile')} onClick={() => picker.current?.click()}>
              <Plus />
            </button>
            <input ref={picker} data-testid="home-file-input" type="file" multiple hidden onChange={(e) => {
              add(attachmentsFrom([...(e.target.files ?? [])]))
              e.target.value = ''
            }} />
            <span className="hint">{t('home.hint')}</span>
          </span>
          <button className="primary" data-testid="home-create" disabled={!ready} onClick={create}>
            {t('home.create')}
          </button>
        </div>
      </div>
      <h2 className="home-section">{t('home.projects')}</h2>
      <div className="home-grid">
        {projects.map((ws) => (
          <button key={ws.project.id} className="project-card" data-testid={ws.project.id === currentId ? 'project-card-current' : 'project-card'} onClick={() => onOpen(ws)}>
            <ProjectCover root={ws.project.root ?? null} empty={ws.scenes.length === 0 ? t('home.noScenes') : ''} />
            <b>{ws.project.title}</b>
            <span className="hint">{t('home.meta', { scenes: ws.scenes.length, agents: ws.agents.length })}</span>
          </button>
        ))}
        {recent.map((root) => (
          <button key={root} className="project-card" data-testid="project-card-recent" title={root} onClick={() => onOpenRecent(root)}>
            <ProjectCover root={root} empty="" />
            <b>{fileName(root)}</b>
            <span className="hint">{folderOf(root)}</span>
          </button>
        ))}
        <button className="project-card" data-testid="project-card-sample" onClick={onOpenSample}>
          <span className="project-cover project-cover-sample">
            <img src={sampleMediaUrl('room-1.png') ?? undefined} alt="" />
            <span className="viewport-label">{t('home.sample')}</span>
          </span>
          <b>{t('sample.title')}</b>
          <span className="hint">{t('home.sampleMeta')}</span>
        </button>
      </div>
    </main>
  )
}
