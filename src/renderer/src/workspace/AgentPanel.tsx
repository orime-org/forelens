import { isValidElement, useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX, type ReactNode } from 'react'
import { timeFormat } from '../app/time-format.js'
import { ArrowDown, ArrowUp, Check, ChevronRight, Copy, Plus, Square } from 'lucide-react'
import type { Agent, Annotation, Attachment, OutputSection, Task } from '../../../shared/workspace/records.js'
import type { Answer } from '../../../shared/ask-user.js'
import { viewedAs, type MadeFile } from '../../../shared/made-files.js'
import { fileAddress, subjectOf } from '../../../shared/workspace/pictures.js'
import { aspectOf } from '../../../shared/picture.js'
import type { Translate } from '../i18n.js'
import { avatarColor, givenFiles, handedOut, isBlank, isOpen, nameOf, workBounds, type Workspace, type WorkspaceAction } from '../app/workspace.js'
import { attachmentsFrom, FileChip, joinFiles } from '../app/files.js'
import { FileTextarea } from '../app/FileTextarea.js'
import Markdown, { type Components, type Options } from 'react-markdown'
import remarkCjkFriendly from 'remark-cjk-friendly'
import remarkGfm from 'remark-gfm'
import { AgreeCard, AskCard, AskedLine, type Asked } from './AskCard.js'
import { RunLine, ThinkingFold, toolText } from './ThinkingFold.js'
import { bridge } from '../bridge.js'
import { Avatar } from './Avatar.js'
import { DerivedOutput } from './DerivedOutput.js'
import { madeName } from '../app/made-name.js'
import { MadeFiles, useMadeFiles, useOpenLink } from './MadeFiles.js'
import { PAPERS, paperName, type Paper } from '../script/papers.js'
import { plannedShots } from '../../../shared/workspace/acting.js'
import { PanelEdge } from './PanelEdge.js'
import { TaskTable } from './TaskTable.js'

// Order of the task list: working first, finished last with the newest on top.
const ORDER: Task['status'][] = ['awaiting_user', 'in_progress', 'verifying', 'delegated', 'queued']

export interface PanelActions {
  look(task: Task): void
  openTaskSource(task: Task): void
  // The place a note was made on, with the chat staying open.
  openNote(note: Annotation): void
  openPaper(paper: Paper): void
  openAssets(): void
  openPage(pageId: string): void
  openAsset(assetId: string): void
  editAgent(agent: Agent): void
  // Ends what the agent is doing now.
  stopAgent(agentId: string): void
}

interface Props {
  ws: Workspace
  dispatch(action: WorkspaceAction): void
  t: Translate
  actions: PanelActions
  dropping: boolean
  // Task ids lit for a few seconds after Take a look.
  highlight: ReadonlySet<string>
}

export function AgentPanel({ ws, dispatch, t, actions, dropping, highlight }: Props): JSX.Element {
  const agent = ws.agents.find((a) => a.id === ws.ui.selectedAgentId) ?? ws.agents[0]!
  const isDirector = agent.template === 'director'
  const tasks = isDirector ? ws.tasks : ws.tasks.filter((k) => k.agentId === agent.id)
  const files = useMadeFiles(ws, agent)
  const tab = ws.ui.agentTab
  // What each tab holds that is under way (`turning`: worked on at this moment) and finished. A chat is never finished:
  // it counts what waits for the user, the questions and the replies that came while another tab was open.
  const jobs = ws.messages.filter((m) => m.agentId === agent.id && m.job).length
  const said = ws.messages.filter((m) => m.agentId === agent.id && m.from === agent.id && !m.ask && !m.job).length
  const read = useRef(new Map<string, number>())
  useEffect(() => {
    if (tab === 'chat' || !read.current.has(agent.id)) read.current.set(agent.id, said)
  }, [tab, agent.id, said])
  const questions = ws.messages.flatMap((m) => (m.agentId === agent.id && m.ask && !m.ask.answers ? m.ask.card.questions : [])).length
  const waiting =
    questions +
    (isDirector ? ws.steps.filter((x) => x.state === 'awaiting_user').length : 0) +
    (tab === 'chat' ? 0 : Math.max(0, said - (read.current.get(agent.id) ?? said)))
  const counts = {
    tasks: {
      // The director's tab is headed by the film's task table: the same numbers as there.
      ...(agent.template === 'director' && ws.steps.length > 0
        ? { doing: ws.steps.filter((s) => s.state !== 'done').length, done: ws.steps.filter((s) => s.state === 'done').length }
        : { doing: tasks.filter(isOpen).length, done: tasks.filter((k) => k.status === 'done').length }),
      turning: tasks.some((k) => k.status === 'in_progress'),
    },
    output: { doing: jobs, turning: true, done: (files?.length ?? 0) + ws.pages.filter((p) => p.agentId === agent.id).length },
  }
  const setTab = (next: typeof tab): void => dispatch({ type: 'selectAgent', agentId: agent.id, tab: next })
  const who = (id: string): string => (id === 'user' ? t('agent.you') : id === 'background' ? t('agent.background') : nameOf(ws, id))
  const templateName = t(`template.${agent.template}`)
  // The character an actor plays, said only when the actor has a name of its own.
  const plays = agent.boundEntityId ? (ws.scenes.map((s) => s.files?.scene.entities[agent.boundEntityId!]?.name).find(Boolean) ?? agent.boundEntityId) : null
  const bound = plays === agent.name ? null : plays

  return (
    <aside className={`agent-panel${dropping ? ' dropping' : ''}`} data-testid="agent-panel" data-drop="chat">
      <PanelEdge t={t} />
      <div className="agent-head">
        <Avatar agent={agent} small />
        <span className="agent-name" title={agent.name}>
          {agent.name}
        </span>
        {(agent.name !== templateName || bound) && <span className="chip">{[templateName, bound].filter(Boolean).join(' · ')}</span>}
        <button className="agent-edit" data-testid="agent-edit" onClick={() => actions.editAgent(agent)}>
          {t('agent.edit')}
        </button>
      </div>
      <div className="agent-tabs" role="tablist">
        {(['chat', 'tasks', 'output'] as const).map((k) => (
          <button key={k} role="tab" data-testid={`tab-${k}`} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {k === 'tasks' && isDirector ? t('agent.tab.allTasks') : t(`agent.tab.${k}`)}
            {k === 'chat' ? (
              waiting > 0 && (
                <span className="tab-count unread-badge" title={t('agent.tab.waiting', { count: waiting })}>
                  {waiting}
                </span>
              )
            ) : (
              <>
                {counts[k].doing > 0 && (
                  <span className={`tab-count${counts[k].turning ? ' turning' : ''}`} title={t('agent.tab.doing', { count: counts[k].doing })}>
                    {counts[k].doing}
                  </span>
                )}
                {counts[k].done > 0 && (
                  <span className="tab-done" title={t('agent.tab.done', { count: counts[k].done })}>
                    <Check />
                    {counts[k].done}
                  </span>
                )}
              </>
            )}
          </button>
        ))}
      </div>
      {isDirector && tab === 'tasks' && <TaskTable root={ws.project.root} steps={ws.steps} t={t} />}
      {/* Each tab of each agent scrolls for itself: the chat from its end, the lists from their newest at the top. */}
      <div key={`${agent.id} ${tab}`} className="agent-body" data-testid="agent-body">
        {tab !== 'chat' && <ToTop t={t} />}
        {tab === 'chat' && <Chat ws={ws} agent={agent} t={t} who={who} actions={actions} dispatch={dispatch} />}
        {tab === 'tasks' && (
          <TaskList ws={ws} tasks={tasks} director={isDirector} t={t} who={who} dispatch={dispatch} actions={actions} highlight={highlight} />
        )}
        {tab === 'output' && <Output ws={ws} agent={agent} files={files} t={t} actions={actions} />}
      </div>
      <Composer ws={ws} agent={agent} dispatch={dispatch} t={t} onStop={() => actions.stopAgent(agent.id)} />
    </aside>
  )
}

// Links in a reply point at files of the project or the web. One that cannot be opened says why beside it.
function ChatLink({ href, children, t }: { href?: string | undefined; children?: ReactNode | undefined; t: Translate }): JSX.Element {
  const [problem, open] = useOpenLink()
  return (
    <>
      <a
        href={href}
        onClick={(event) => {
          event.preventDefault()
          if (href) open(href)
        }}
      >
        {children}
      </a>
      {problem && <span className="hint"> {t(problem)}</span>}
    </>
  )
}

// What the agent called a block of text: the words after the fence that opens it. `text` says nothing about it.
function blockName(block: ReactNode): string | null {
  if (!isValidElement<{ className?: string; node?: { data?: { meta?: string | null } } }>(block)) return null
  const first = /language-(\S+)/.exec(block.props.className ?? '')?.[1]
  return first && !/^(text|txt|plaintext)$/i.test(first) ? [first, block.props.node?.data?.meta].filter(Boolean).join(' ') : null
}

// Text an agent sets apart to be taken as it is, such as a prompt or a command: what it is and a copy button in a bar
// on top, the text under it wrapped to the panel and copied whole.
function CodeBlock({ children, t }: { children?: ReactNode | undefined; t: Translate }): JSX.Element {
  const box = useRef<HTMLPreElement>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <div className="code-block">
      <div className="code-block-bar">
        <span>{blockName(children) ?? t('chat.textBlock')}</span>
        <button
          className="icon-button"
          data-testid="copy-block"
          title={t(copied ? 'chat.copied' : 'chat.copy')}
          onClick={() => void navigator.clipboard.writeText((box.current?.textContent ?? '').trimEnd()).then(() => setCopied(true))}
        >
          {copied ? <Check /> : <Copy />}
        </button>
      </div>
      <pre ref={box}>{children}</pre>
    </div>
  )
}

// Made once: a link made anew on every render would forget what it says.
export const useLinks = (t: Translate): Components =>
  useMemo(
    () => ({
      a: (link) => (
        <ChatLink href={link.href} t={t}>
          {link.children}
        </ChatLink>
      ),
      img: (picture) => (
        <ChatLink href={typeof picture.src === 'string' ? picture.src : undefined} t={t}>
          {picture.alt || picture.src}
        </ChatLink>
      ),
      pre: (block) => <CodeBlock t={t}>{block.children}</CodeBlock>,
    }),
    [t],
  )

// Bold and italics are found beside Chinese, Japanese and Korean punctuation too, where plain Markdown shows the stars.
export function ChatMarkdown({ links, text, rehypePlugins }: { links: Components; text: string } & Pick<Options, 'rehypePlugins'>): JSX.Element {
  return (
    <Markdown remarkPlugins={[remarkGfm, remarkCjkFriendly]} rehypePlugins={rehypePlugins} components={links}>
      {text}
    </Markdown>
  )
}

// A file the user sent opens like a link to it.
function SentFile({ file, t }: { file: Attachment; t: Translate }): JSX.Element {
  const [problem, open] = useOpenLink()
  const { path } = file
  return (
    <>
      <FileChip file={file} {...(path ? { onOpen: () => open(path.split('/').map(encodeURIComponent).join('/')) } : {})} />
      {problem && <span className="hint">{t(problem)}</span>}
    </>
  )
}

// What a message was a note on: the words alone would not say, once the picture is closed.
function NoteSource({ ws, t, note, quote, onOpen }: { ws: Workspace; t: Translate; note: Annotation; quote: string | undefined; onOpen(): void }): JSX.Element {
  const { on } = note
  const asset =
    on.kind === 'image' ? ws.assets.find((a) => a.id === on.assetId) : on.kind === 'file' ? { url: fileAddress(on.path), media: viewedAs(on.path) } : undefined
  return (
    <button className="note-source" data-testid="note-source" onClick={onOpen}>
      {asset?.url && (asset.media === 'video' || asset.media === 'image') && (
        <span className="file-thumb">{asset.media === 'video' ? <video src={asset.url} muted /> : <img src={asset.url} alt="" />}</span>
      )}
      <span>
        {t('annotation.selection')} · {annotationPlace(ws, on, t)}
        {quote && <span className="task-quote">{quote}</span>}
      </span>
    </button>
  )
}

// The way back to the newest of a list, which is its first, once the user has scrolled down: it stands where it leads,
// at the top.
function ToTop({ t }: { t: Translate }): JSX.Element {
  const mark = useRef<HTMLDivElement>(null)
  const [away, setAway] = useState(false)
  useEffect(() => {
    const box = mark.current!.parentElement!
    const onScroll = (): void => setAway(box.scrollTop > 40)
    box.addEventListener('scroll', onScroll)
    return () => box.removeEventListener('scroll', onScroll)
  }, [])
  return (
    <div ref={mark} className="chat-end list-top">
      {away && (
        <button className="to-end" data-testid="to-top" title={t('chat.toTop')} onClick={() => mark.current!.parentElement!.scrollTo(0, 0)}>
          <ArrowUp />
        </button>
      )}
    </div>
  )
}

function Chat({
  ws,
  agent,
  t,
  who,
  actions,
  dispatch,
}: {
  ws: Workspace
  agent: Agent
  t: Translate
  who(id: string): string
  actions: PanelActions
  dispatch(action: WorkspaceAction): void
}): JSX.Element {
  const links = useLinks(t)
  const messages = ws.messages.filter((m) => m.agentId === agent.id)
  const end = useRef<HTMLDivElement>(null)
  // The chat follows its newest line until the user scrolls up to read, and again once they are back at the end.
  const following = useRef(true)
  const [away, setAway] = useState(false)
  const toEnd = (): void => {
    following.current = true
    setAway(false)
    end.current?.scrollIntoView({ block: 'end' })
  }
  useEffect(() => {
    const box = end.current?.parentElement
    if (!box) return
    let top = box.scrollTop
    const onScroll = (): void => {
      if (box.scrollHeight - box.scrollTop - box.clientHeight < 40) following.current = true
      else if (box.scrollTop < top) following.current = false
      top = box.scrollTop
      setAway(!following.current)
    }
    // The strips above the message box come and go and change how much of the chat shows.
    const resized = new ResizeObserver(() => {
      if (following.current) end.current?.scrollIntoView({ block: 'end' })
    })
    resized.observe(box)
    box.addEventListener('scroll', onScroll)
    return () => {
      resized.disconnect()
      box.removeEventListener('scroll', onScroll)
    }
  }, [messages.length === 0])
  // Block bodies: scrollIntoView returns a promise in this Chromium, which React would take for the effect's cleanup.
  // What the user says themselves, and another agent's chat, start at the end again.
  useEffect(() => {
    toEnd()
  }, [messages.filter((m) => m.from === 'user').length, agent.id])
  // Any message may grow: a job's card can follow a reply that is still being written.
  useEffect(() => {
    if (following.current) end.current?.scrollIntoView({ block: 'end' })
  }, [ws.messages])
  if (messages.length === 0) return <p className="none">{t('chat.empty')}</p>
  const time = timeFormat()
  const bounds = workBounds(ws, agent.id)
  return (
    <>
      {messages.map((m) => {
        const task = m.taskId ? ws.tasks.find((k) => k.id === m.taskId) : undefined
        const note = m.from === 'user' && m.taskId ? ws.annotations.find((a) => a.taskId === m.taskId) : undefined
        const running =
          task?.status === 'in_progress' &&
          m.from === agent.id &&
          !m.ask &&
          ws.messages.filter((x) => x.taskId === m.taskId && x.from === agent.id).at(-1)?.id === m.id
        // One thing moves while the agent works: the tool it uses, that it is thinking, or the end of what it writes.
        const tool = running && m.tool !== 'ask' ? m.tool : undefined
        const thinkingNow = running && !m.text && !tool
        if (!running && isBlank(m)) return null
        const bound = bounds.get(m.id)
        // An answer to an earlier question and a note are work of their own, begun after this turn.
        const waits = m.from === 'user' && task?.status === 'queued' && ws.tasks.some((k) => k.agentId === agent.id && k.status === 'in_progress')
        const body = (
          <>
            {m.note && <span className="message-note">{m.note}</span>}
            {m.from !== 'user' && m.from !== agent.id && !m.note && (
              <span className="message-note">
                {t(ws.tasks.some((k) => k.id === m.taskId && k.source === 'report') ? 'chat.handedBackBy' : 'chat.assignedBy', { name: who(m.from) })}
              </span>
            )}
            {m.from === agent.id && (m.thinking || thinkingNow) && (
              <ThinkingFold t={t} text={m.thinking?.text ?? ''} {...(m.thinking?.ms !== undefined ? { ms: m.thinking.ms } : {})} running={thinkingNow} />
            )}
            {note && <NoteSource ws={ws} t={t} note={note} quote={task?.quote} onOpen={() => actions.openNote(note)} />}
            {m.text &&
              (m.from !== 'user' ? (
                <div className={`message-text markdown${running && !tool ? ' writing' : ''}`}>
                  <ChatMarkdown links={links} text={m.text} />
                </div>
              ) : (
                <span className="message-text">{m.text}</span>
              ))}
            {tool && <RunLine text={toolText(t, tool)} />}
            {m.ask?.card.questions.map((q, i) => (
              <AskedLine key={i} t={t} question={q} index={i} answers={m.ask!.answers} markdown={(text) => <ChatMarkdown links={links} text={text} />} />
            ))}
            {m.attachments.map((a) => (
              <SentFile key={a.id} file={a} t={t} />
            ))}
            {m.action === 'look' && task && (
              <button className="look" onClick={() => actions.look(task)}>
                {t('notification.look')}
              </button>
            )}
          </>
        )
        return (
          <div key={m.id} className={`message${m.from === 'user' ? ' message-sent' : ''}`} data-testid="message">
            {m.from === 'user' ? <div className="message message-user">{body}</div> : body}
            {/* When work was asked for, and when all of it was done; nothing in between has a time. */}
            {(bound || m.from === 'user') && (
              <div className="message-foot">
                {(m.unread || waits) && (
                  <span className="message-note" data-testid="unread">
                    {t(m.unread ? 'chat.unread' : 'chat.unreadTurn')}
                  </span>
                )}
                <time className="at" data-testid={bound === 'done' ? 'work-done' : 'message-time'} dateTime={m.at}>
                  {bound === 'done' && <Check className="task-status-done" />}
                  {time.format(new Date(m.at))}
                </time>
              </div>
            )}
          </div>
        )
      })}
      <div ref={end} />
      {away && (
        <div className="chat-end">
          <button className="to-end" data-testid="chat-to-end" title={t('chat.toEnd')} onClick={toEnd}>
            <ArrowDown />
          </button>
        </div>
      )}
    </>
  )
}

// What a task asks for or came back with: its first lines, and the rest on a click.
function TaskWords({ t, text, result }: { t: Translate; text: string; result?: boolean }): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [cut, setCut] = useState(false)
  const links = useLinks(t)
  useLayoutEffect(() => {
    if (!open && box.current) setCut(box.current.scrollHeight > box.current.clientHeight + 1)
  }, [text, open])
  return (
    <>
      <div ref={box} className={`task-words markdown${open ? '' : ' short'}${result ? ' result' : ''}`}>
        <ChatMarkdown links={links} text={text} />
      </div>
      {cut && (
        <button
          className="task-more"
          onClick={(e) => {
            e.stopPropagation()
            setOpen(!open)
          }}
        >
          {t(open ? 'task.less' : 'task.more')}
        </button>
      )}
    </>
  )
}

function TaskList({
  ws,
  tasks,
  director,
  t,
  who,
  dispatch,
  actions,
  highlight,
}: {
  ws: Workspace
  tasks: Task[]
  director: boolean
  t: Translate
  who(id: string): string
  dispatch(a: WorkspaceAction): void
  actions: PanelActions
  highlight: ReadonlySet<string>
}): JSX.Element {
  if (tasks.length === 0) return <p className="none">{t('task.empty')}</p>
  // What waits for the user, then what is going on, then what waits its turn; what is over comes last, the newest first.
  const open = tasks.filter(isOpen).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status))
  const over = tasks.filter((k) => !isOpen(k)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const time = timeFormat()
  const card = (k: Task): JSX.Element => {
    const owner = ws.agents.find((a) => a.id === k.agentId)
    const note = ws.messages.find((m) => m.taskId === k.id && m.from === 'background')?.note
    const annotation = k.annotationId ? ws.annotations.find((a) => a.id === k.annotationId) : undefined
    return (
      <div
        key={k.id}
        className={`task${annotation ? ' task-from-note' : ''}${highlight.has(k.id) ? ' highlighted' : ''}`}
        data-testid={`task-${k.id}`}
        onClick={annotation ? () => actions.openTaskSource(k) : undefined}
      >
        <div className="task-row">
          {owner && avatarColor(owner) && <span className={`who-dot avatar-${avatarColor(owner)}`} title={owner.name} />}
          <span className={`task-status task-status-${k.status}`}>
            {t(`task.status.${k.status}`)}
            {k.status === 'in_progress' && k.progress && ` ${t('task.step', { step: k.progress.step, steps: k.progress.steps })}`}
            {k.status === 'delegated' && k.delegatedTo && ` · ${t('task.delegatedTo', { name: who(k.delegatedTo) })}`}
            {k.status === 'done' && ws.agents.find((a) => a.id === k.agentId)?.template !== 'director' && ` · ${t('task.verified')}`}
          </span>
          <span className="hint">
            {t(`task.source.${k.assignedBy === 'background' ? 'report' : k.source}`, { who: who(k.assignedBy) })}
            {director && ` → ${who(k.agentId)}`}
            {annotation && ` · ${annotationPlace(ws, annotation.on, t)}`}
          </span>
          {/* When it was given or, once it is over, when it ended; both on hover. */}
          <span className="at" data-testid="task-time" title={isOpen(k) ? undefined : time.formatRange(new Date(k.createdAt), new Date(k.updatedAt))}>
            {time.format(new Date(isOpen(k) ? k.createdAt : k.updatedAt))}
          </span>
        </div>
        {note && <div>{note}</div>}
        {k.quote && <div className="task-quote">{k.quote}</div>}
        <TaskWords t={t} text={k.content} />
        {k.status === 'in_progress' && k.progress && (
          <div className="task-bar">
            <i style={{ width: `${(k.progress.step / k.progress.steps) * 100}%` }} />
          </div>
        )}
        {k.result && <TaskWords t={t} text={k.result} result />}
        <div className="task-actions">
          {k.undoable && k.status === 'done' && (
            <button
              data-testid={`undo-${k.id}`}
              onClick={(e) => {
                e.stopPropagation()
                dispatch({ type: 'undoTask', taskId: k.id })
              }}
            >
              {t('task.undo')}
            </button>
          )}
          {k.status === 'done' && !k.seen && (
            <button
              data-testid={`look-${k.id}`}
              className="look"
              onClick={(e) => {
                e.stopPropagation()
                actions.look(k)
              }}
            >
              {t('notification.look')}
            </button>
          )}
        </div>
      </div>
    )
  }
  if (!director) return <>{[...open, ...over].map(card)}</>
  const groups: [string, Task[]][] = [
    ['task.group.forYou', open.filter((k) => k.status === 'awaiting_user')],
    ['task.group.working', open.filter((k) => k.status !== 'awaiting_user')],
    ['task.group.done', over],
  ]
  return (
    <>
      {groups
        .filter(([, list]) => list.length > 0)
        .map(([key, list]) => (
          <section key={key} className="task-group">
            <h4>
              {t(key)} <span className="hint">{list.length}</span>
            </h4>
            {list.map(card)}
          </section>
        ))}
    </>
  )
}

export function annotationPlace(ws: Workspace, on: Workspace['annotations'][number]['on'], t: Translate): string {
  const scene = (id: string): string => ws.scenes.find((s) => s.id === id)?.title ?? id
  switch (on.kind) {
    case 'picture': {
      const name = on.entityId ? (ws.scenes.find((s) => s.id === on.sceneId)?.files?.scene.entities[on.entityId]?.name ?? on.entityId) : null
      return [t('annotation.at', { scene: scene(on.sceneId), seconds: (on.frame / ws.project.format.fps).toFixed(1) }), name].filter(Boolean).join(' · ')
    }
    case 'image':
      const asset = ws.assets.find((a) => a.id === on.assetId)
      return t('annotation.onImage', { name: asset ? (subjectOf(asset) ?? asset.label) : on.assetId })
    case 'file':
      return on.seconds === undefined ? madeName(t, on.path) : t('annotation.at', { scene: madeName(t, on.path), seconds: on.seconds.toFixed(1) })
    case 'page':
      return t('annotation.onPage', { name: ws.pages.find((p) => p.id === on.pageId)?.title ?? on.pageId })
    case 'script':
      return t(`paper.${on.paper ?? 'script'}`)
    case 'scene':
      return scene(on.sceneId)
    case 'timeline':
      return t('annotation.at', { scene: scene(on.sceneId), seconds: ((on.frame ?? on.startFrame) / ws.project.format.fps).toFixed(1) })
  }
}

// The film's papers in the order they are made, each opened across the main area.
function Papers({ ws, t, open }: { ws: Workspace; t: Translate; open(paper: Paper): void }): JSX.Element {
  const shots = ws.scenes.reduce((n, s) => n + plannedShots(s.summary).shots.length, 0)
  const now: Record<Paper, string> = {
    original: ws.project.original ? paperName(ws.project.original) : t('paper.noOriginal'),
    script: ws.script.sections.length > 0 ? t('paper.scenes', { count: ws.script.sections.length }) : t('paper.none'),
    plan: ws.project.style ? aspectOf(ws.project.format) : t('paper.none'),
    shots: shots > 0 ? t('paper.shotCount', { count: shots }) : t('paper.none'),
  }
  return (
    <section className="output-section" data-testid="papers">
      <h4>{t('paper.heading')}</h4>
      <div>
        {PAPERS.map((k) => (
          <button key={k} className="paper-row" data-testid={`paper-${k}`} onClick={() => open(k)}>
            <span>{t(`paper.${k}`)}</span>
            <span className="hint" title={now[k]}>
              {now[k]}
            </span>
            <ChevronRight />
          </button>
        ))}
      </div>
    </section>
  )
}

function Output({ ws, agent, files, t, actions }: { ws: Workspace; agent: Agent; files: MadeFile[] | null; t: Translate; actions: PanelActions }): JSX.Element {
  const sections: OutputSection[] = ws.outputs[agent.id] ?? []
  const pages = ws.pages.filter((p) => p.agentId === agent.id)
  // The director keeps the film's papers.
  const director = agent.template === 'director'
  if (files === null) return <></>
  if (sections.length === 0 && pages.length === 0 && files.length === 0 && !director) return <p className="none">{t('output.empty')}</p>
  return (
    <>
      {director && <Papers ws={ws} t={t} open={actions.openPaper} />}
      {pages.length > 0 && (
        <section className="output-section">
          <h4>{t('output.pages')}</h4>
          {pages.map((p) => (
            <button key={p.id} data-testid={`page-button-${p.id}`} onClick={() => actions.openPage(p.id)}>
              {p.title}
            </button>
          ))}
        </section>
      )}
      {sections.map((s) => (
        <section key={s.title} className="output-section" data-testid="output-section">
          <h4>{s.title}</h4>
          {s.parts.map((p, i) => {
            switch (p.kind) {
              case 'text':
                return <p key={i}>{p.text}</p>
              case 'tags':
                return (
                  <div key={i}>
                    {p.tags.map((tag) => (
                      <span key={tag.text} className={`chip chip-${tag.tone}`}>
                        {tag.text}
                      </span>
                    ))}
                  </div>
                )
              case 'list':
                return (
                  <ul key={i}>
                    {p.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )
              case 'code':
                return (
                  <div key={i}>
                    <span className="hint">{p.file}</span>
                    <pre className="code">{p.code}</pre>
                  </div>
                )
              case 'references':
                return (
                  <div key={i} className="tiles">
                    {p.assetIds.map((id) => {
                      const a = ws.assets.find((x) => x.id === id)
                      if (!a) return null
                      return (
                        <button key={id} className={`tile${a.url ? '' : ' tile-needed'}`} title={a.label} onClick={() => a.url && actions.openAsset(id)}>
                          <span className="tile-picture">{a.url ? <img src={a.url} alt="" /> : t(`asset.step.${a.step}`)}</span>
                          <span className="tile-caption">{a.label}</span>
                        </button>
                      )
                    })}
                  </div>
                )
              case 'button':
                return (
                  <button
                    key={i}
                    onClick={() =>
                      p.action === 'openScript'
                        ? actions.openPaper('script')
                        : p.action === 'openAssets'
                          ? actions.openAssets()
                          : p.pageId && actions.openPage(p.pageId)
                    }
                  >
                    {p.label}
                  </button>
                )
              case 'derived':
                return <DerivedOutput key={i} ws={ws} agent={agent} from={p.from} t={t} />
            }
          })}
        </section>
      ))}
      {files.length > 0 && <MadeFiles files={files} ws={ws} t={t} />}
    </>
  )
}

function Composer({
  ws,
  agent,
  dispatch,
  t,
  onStop,
}: {
  ws: Workspace
  agent: Agent
  dispatch(a: WorkspaceAction): void
  t: Translate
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
  const answer = (m: Asked, answers: Answer): void => {
    dispatch({ type: 'agentAnswered', callId: m.ask.callId, answers })
    const message = { ...m, ask: { ...m.ask, answers } }
    void bridge.answerAgent(ws.project.root, message).then((taken) => taken || dispatch({ type: 'answerLate', message }))
  }
  return (
    <div className="composer-area">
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
      <AskCard t={t} asks={asks} markdown={(text) => <ChatMarkdown links={links} text={text} />} onAnswer={answer} />
      {/* A question of the director comes first. */}
      {agent.template === 'director' && asks.length === 0 && (
        <AgreeCard
          t={t}
          steps={ws.steps.filter((s) => s.state === 'awaiting_user')}
          onAnswer={(title, change) => dispatch({ type: 'answerStep', title, ...(change ? { change } : {}) })}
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
