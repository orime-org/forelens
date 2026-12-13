import { useState, type JSX } from 'react'
import type { Translate } from '../i18n.js'
import type { Workspace } from '../app/workspace.js'

interface Props {
  t: Translate
  // The project open in this window, shown as a panel so the user can go back to it.
  ws: Workspace | null
  onNew(idea: string): void
  onOpenSample(): void
  onOpenCurrent(): void
  onOpenFolder(): void
  onNewFolder(): void
}

export function Home({ t, ws, onNew, onOpenSample, onOpenCurrent, onOpenFolder, onNewFolder }: Props): JSX.Element {
  const [idea, setIdea] = useState('')
  const [composing, setComposing] = useState(false)
  const create = (): void => {
    if (idea.trim()) onNew(idea.trim())
  }
  return (
    <main className="home" data-testid="home">
      <h1 className="home-title">{t('home.title')}</h1>
      <div className="home-new">
        <textarea
          data-testid="home-idea"
          value={idea}
          placeholder={t('home.placeholder')}
          onChange={(e) => setIdea(e.target.value)}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
          onKeyDown={(e) => {
            // Enter creates the project; Shift+Enter starts a new line; nothing happens while an input method composes.
            if (e.key === 'Enter' && !e.shiftKey && !composing && !e.nativeEvent.isComposing) {
              e.preventDefault()
              create()
            }
          }}
        />
        <div className="home-new-row">
          <span className="hint">{t('home.hint')}</span>
          <button className="primary" data-testid="home-create" disabled={!idea.trim()} onClick={create}>
            {t('home.create')}
          </button>
        </div>
      </div>
      <div className="home-grid">
        {ws && ws.project.source !== 'sample' && (
          <button className="project-card" data-testid="project-card-current" onClick={onOpenCurrent}>
            <span className="project-cover">{ws.scenes.length === 0 ? t('home.noScenes') : ''}</span>
            <b>{ws.project.title}</b>
            <span className="hint">{t('home.meta', { scenes: ws.scenes.length, agents: ws.agents.length })}</span>
          </button>
        )}
        <button className="project-card" data-testid="project-card-sample" onClick={onOpenSample}>
          <span className="project-cover project-cover-sample">{t('home.sample')}</span>
          <b>{t('sample.title')}</b>
          <span className="hint">{t('home.sampleMeta')}</span>
        </button>
      </div>
      <div className="row-actions">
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
