import { useEffect, useRef, useState, type JSX } from 'react'
import { ArrowUp, ChevronRight, Plus, Square } from 'lucide-react'
import type { Agent, Attachment, Shown } from '../../../shared/workspace/records.js'
import type { MadeFile } from '../../../shared/made-files.js'
import type { Answer } from '../../../shared/ask-user.js'
import type { Translate } from '../i18n.js'
import { givenFiles, handedOut, shownFor, type Workspace, type WorkspaceAction } from '../app/workspace.js'
import { attachmentsFrom, FileChip, joinFiles } from '../app/files.js'
import { FileTextarea } from '../app/FileTextarea.js'
import { AgreeCard, AskCard, type Asked } from './AskCard.js'
import { RunLine, toolText } from './ThinkingFold.js'
import { bridge } from '../bridge.js'
import { useLinks, ChatMarkdown } from './ChatMarkdown.js'

export function Composer({
  ws,
  agent,
  dispatch,
  t,
  shown,
  made,
  onSee,
  onStop,
}: {
  ws: Workspace
  agent: Agent
  dispatch(a: WorkspaceAction): void
  t: Translate
  // Out of sight behind another tab it keeps what is being written.
  shown: boolean
  // What the agent made.
  made: MadeFile[]
  // Opens what a row that waits for the user is about.
  onSee(what: Shown): void
  onStop(): void
}): JSX.Element {
  const [text, setText] = useState('')
  const [files, setFiles] = useState<Attachment[]>([])
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const add = (e: Event): void => setFiles((f) => joinFiles(f, (e as CustomEvent<Attachment[]>).detail))
    window.addEventListener('forelens:chat-files', add)
    return () => window.removeEventListener('forelens:chat-files', add)
  }, [])
  const queue = ws.queue.filter((q) => q.agentId === agent.id)
  const jobs = ws.messages.filter((m) => m.agentId === agent.id).flatMap((m) => (m.job ? [{ id: m.id, ...m.job }] : []))
  const send = (): void => {
    if (!text.trim() && files.length === 0) return
    dispatch({ type: 'send', agentId: agent.id, text, attachments: files })
    setText('')
    setFiles([])
  }
  // What was said to this agent from this box; a note is left out, its words are about the place it was made on.
  const sent = [...ws.messages.filter((m) => m.agentId === agent.id && m.from === 'user' && !ws.annotations.some((a) => a.taskId === m.taskId)), ...queue]
    .map((m) => ({ text: m.text === t('chat.filesOnly', { count: m.attachments.length }) ? '' : m.text, files: m.attachments }))
    .reverse()
  const working = handedOut(ws, agent.id)
  const links = useLinks(t)
  const asks = ws.messages.filter((m): m is Asked => m.agentId === agent.id && m.ask !== undefined && !m.ask.answers)
  const spoke = Math.max(0, ...ws.messages.filter((m) => m.agentId === agent.id && m.from === 'user').map((m) => Date.parse(m.at)))
  const pages = asks.length > 0 ? made.filter((f) => f.path.startsWith('pages/') && f.at > spoke).map((f) => f.path) : []
  const answer = (m: Asked, answers: Answer): void => {
    dispatch({ type: 'agentAnswered', callId: m.ask.callId, answers })
    const message = { ...m, ask: { ...m.ask, answers } }
    void bridge.answerAgent(ws.project.root, message).then((taken) => taken || dispatch({ type: 'answerLate', message }))
  }
  return (
    <div className="composer-area" hidden={!shown}>
      {working.length > 0 && (
        <div className="tray" data-testid="crew-tray">
          <RunLine text={t('chat.crewWorking')} />
          {working.map((w, i) => {
            const name = ws.agents.find((a) => a.id === w.agentId)?.name ?? ''
            const now = w.asking ? t('rail.asking') : w.doing || (w.tool ? toolText(t, w.tool) : '')
            return (
              <button
                key={i}
                className="tray-item tray-open"
                data-testid="crew-open"
                onClick={() => dispatch({ type: 'selectAgent', agentId: w.agentId, tab: 'chat' })}
              >
                <span className="tray-open-text">
                  <span className="tray-text">{t('chat.crewDoing', { name, title: w.title })}</span>
                  {now && (
                    <span className="tray-now" title={now}>
                      {now}
                    </span>
                  )}
                </span>
                <ChevronRight />
              </button>
            )
          })}
        </div>
      )}
      {jobs.length > 0 && (
        <div className="tray" data-testid="jobs-tray">
          <RunLine text={t('chat.backgroundRunning', { count: jobs.length })} />
          {jobs.map((j) => {
            const now = [j.doing, j.said].filter(Boolean).join(' · ')
            return (
              <div key={j.id} className="tray-item">
                <div className="tray-text">{j.title}</div>
                {now && (
                  <div className="tray-now" title={now}>
                    {now}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      {queue.length > 0 && (
        <div className="tray" data-testid="queue-tray">
          <div className="hint">{t('queue.title', { count: queue.length })}</div>
          {queue.map((q) => (
            <div key={q.id} className="tray-item">
              <div className="tray-text">{q.text || t('chat.filesOnly', { count: q.attachments.length })}</div>
              <div className="tray-actions">
                <button
                  data-testid="queue-withdraw"
                  onClick={() => {
                    // A withdrawn message goes back into the box above what is being typed (demo L1040).
                    setText([q.text, text].filter(Boolean).join('\n'))
                    setFiles([...files, ...q.attachments])
                    dispatch({ type: 'removeQueued', queueId: q.id })
                  }}
                >
                  {t('queue.withdraw')}
                </button>
                <button data-testid="queue-remove" onClick={() => dispatch({ type: 'removeQueued', queueId: q.id })}>
                  {t('queue.remove')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <AskCard t={t} asks={asks} pages={pages} markdown={(text) => <ChatMarkdown links={links} text={text} />} onAnswer={answer} />
      {/* A question of the director comes first. */}
      {agent.template === 'director' && asks.length === 0 && (
        <AgreeCard
          t={t}
          steps={ws.steps.filter((s) => s.state === 'awaiting_user')}
          shownOf={(s) => shownFor(ws, s)}
          onSee={onSee}
          onAnswer={(title, change) => dispatch({ type: 'answerStep', title, ...(change === undefined ? {} : { change }) })}
        />
      )}
      {files.length > 0 && (
        <div className="attachments">
          {files.map((f) => (
            <FileChip key={f.id} file={f} onRemove={() => setFiles(files.filter((x) => x.id !== f.id))} />
          ))}
        </div>
      )}
      <div className="composer">
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            setFiles(joinFiles(files, attachmentsFrom([...(e.target.files ?? [])])))
            e.target.value = ''
          }}
        />
        <FileTextarea
          key={agent.id}
          testId="composer"
          sent={sent}
          value={text}
          placeholder={t('chat.placeholder', { name: agent.name })}
          files={files}
          earlier={givenFiles(ws)}
          onValue={setText}
          onFiles={setFiles}
          onSend={send}
        />
        <div className="composer-row">
          <button className="icon-button" title={t('chat.addFile')} onClick={() => picker.current?.click()}>
            <Plus />
          </button>
          {ws.project.source !== 'sample' && ws.tasks.some((k) => k.agentId === agent.id && k.status === 'in_progress') && (
            <button className="icon-button composer-stop" data-testid="stop" title={t('chat.stop')} onClick={onStop}>
              <Square />
            </button>
          )}
          <button
            className="primary icon-button composer-send"
            data-testid="send"
            disabled={!text.trim() && files.length === 0}
            title={t('chat.send')}
            onClick={send}
          >
            <ArrowUp />
          </button>
        </div>
      </div>
    </div>
  )
}
