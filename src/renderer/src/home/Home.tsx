import { useRef, useState, type JSX } from 'react'
import { attachmentsFrom, droppedFiles, FileChip } from '../app/files.js'
import type { Translate } from '../i18n.js'
import type { Workspace } from '../app/workspace.js'
import type { Attachment } from '../../../shared/workspace/records.js'
import { sampleMediaUrl } from '../sample/media.js'

interface Props {
  t: Translate
  // The projects opened in this window, newest first, each shown as a panel the user can go back to.
  projects: Workspace[]
  currentId: string | null
  onNew(idea: string, files: Attachment[]): void
  // Where a started project's folder is made, and a way to choose another place.
  projectsDir: string | null
  onPickProjectsDir(): void
  onOpenSample(): void
  onOpen(project: Workspace): void
  onOpenFolder(): void
  onNewFolder(): void
}

export function Home({ t, projects, currentId, onNew, projectsDir, onPickProjectsDir, onOpenSample, onOpen, onOpenFolder, onNewFolder }: Props): JSX.Element {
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
            <button className="composer-plus" data-testid="home-add-file" title={t('chat.addFile')} onClick={() => picker.current?.click()}>
              +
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
      <div className="home-save-to">
        <span className="hint">{t('home.saveTo')}</span>
        <code className="path" data-testid="home-projects-dir" title={projectsDir ?? ''}>
          {projectsDir}
        </code>
        <button data-testid="home-projects-dir-change" onClick={onPickProjectsDir}>
          {t('setup.projectsDir.change')}
        </button>
      </div>
      <div className="home-grid">
        {projects.map((ws) => (
          <button key={ws.project.id} className="project-card" data-testid={ws.project.id === currentId ? 'project-card-current' : 'project-card'} onClick={() => onOpen(ws)}>
            <span className="project-cover">{ws.scenes.length === 0 ? t('home.noScenes') : ''}</span>
            <b>{ws.project.title}</b>
            <span className="hint">{t('home.meta', { scenes: ws.scenes.length, agents: ws.agents.length })}</span>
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
      <div className="row-actions home-folder-actions">
        <button data-testid="project-open" onClick={onOpenFolder}>
          {t('project.open')}
        </button>
        <button data-testid="project-new" onClick={onNewFolder}>
          {t('project.new')}
        </button>
      </div>
    </main>
  )
}
