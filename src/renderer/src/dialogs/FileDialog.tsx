import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type JSX, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { isCheck, viewedAs, type LinkedFile } from '../../../shared/made-files.js'
import { baseOf, fileAddress, fileOf, stateOf } from '../../../shared/workspace/pictures.js'
import type { Annotation, AnnotationOn, Asset, Attachment } from '../../../shared/workspace/records.js'
import { sceneLabel, type Translate } from '../i18n.js'
import { shownMoment } from '../app/shown-moment.js'
import { nameOf, pictured, pinOf, type Workspace } from '../app/workspace.js'
import { Notable, type TextMark } from '../script/Notable.js'
import { ActingLine } from '../script/ScriptView.js'
import { ChatMarkdown, useLinks } from '../workspace/ChatMarkdown.js'
import { madeName } from '../app/made-name.js'
import { useOpenLink } from '../workspace/MadeFiles.js'
import { FileChip } from '../app/files.js'
import { libraryCards, sceneNames, scenesOf } from '../app/library.js'
import { Cover } from '../library/AssetLibrary.js'
import { bridge } from '../bridge.js'
import { PageFile } from '../pages/PageFile.js'
import { Pin } from '../workspace/Pin.js'
import { Dialog } from './Dialog.js'
import type { LookedAt } from './looked-at.js'

// What is open: a file of the library, or any other file of the project folder. One that is gone says so.
export type Viewed = { assetId: string } | (LinkedFile & { problem?: string })

interface Props {
  ws: Workspace
  looked: LookedAt
  t: Translate
  onAnnotate(on: AnnotationOn, at: { x: number; y: number }, extra: { quote?: string; shown?: Attachment[] }): void
  onSay(on: AnnotationOn, text: string): void
  // Said to the director in the chat.
  onAsk(text: string): void
  onPin(annotation: Annotation): void
  // Annotation ids lit for a few seconds after Take a look.
  highlight: ReadonlySet<string>
}

const projectFile = (a: Asset | undefined): string | undefined => (a?.url?.startsWith('forelens-file:') ? fileOf(a.url).normalize() : undefined)

// The words around them end the sentences, which an agent has often ended already.
const stateHint = (t: Translate, { changes, stays }: { changes: string; stays: string }): string =>
  t('file.stateHint', { changes: changes.replace(/[。.]+$/, ''), stays: stays.replace(/[。.]+$/, '') })

// A picture, video, sound or text of the project, with the notes on it: on a picture they are pinned to a point, in a
// video to a point at a moment, in a sound to a moment, in a text to words. The box beside it takes one on all of it.
export function FileDialog({ ws, looked, t, onAnnotate, onSay, onAsk, onPin, highlight }: Props): JSX.Element {
  const { back, close, moments } = looked
  const viewed = looked.viewed!
  const asset = 'assetId' in viewed ? ws.assets.find((a) => a.id === viewed.assetId)! : ws.assets.find((a) => projectFile(a) === viewed.path.normalize())
  const path = 'assetId' in viewed ? projectFile(asset) : viewed.path
  const media = asset?.media ?? viewedAs(path!)
  // Written over, a file has the same address: the time makes the window read it again.
  const [opened] = useState(() => Date.now())
  const address = path ? fileAddress(path) : (asset?.url ?? '')
  const url = path ? `${address}?at=${opened}` : address
  const title = asset ? (asset.owner ? `${nameOf(ws, asset.owner)} · ${asset.label}` : asset.label) : ('title' in viewed && viewed.title) || madeName(t, path!)
  const problem = 'problem' in viewed ? viewed.problem : undefined

  // The card of the library it is on, for its other versions and the scenes that use it.
  const card = useMemo(() => (asset ? libraryCards(ws, t).find((c) => c.versions.includes(asset)) : undefined), [ws.assets, asset])
  const usedIn = useMemo(() => (card ? sceneNames(ws, scenesOf(ws, card, t), t) : []), [card, ws.scenes])

  // A character is their look, their voice and what they do and feel in each shot.
  const voices = card?.kind === 'characters' ? ws.assets.filter((a) => a.media === 'audio' && a.url && pictured(ws, a) === card.name) : []
  const voice = voices.findLast((a) => a.step === 'ready') ?? voices.at(-1)
  const acting =
    card?.kind === 'characters'
      ? ws.scenes.flatMap((s, i) => (s.acting ?? []).filter((a) => a.name === card.name).map((a) => ({ scene: sceneLabel(t, i, s.title), a })))
      : []

  // A thing or place is what becomes of it from scene to scene: the states it is in, and who does something with it.
  const way =
    card?.kind === 'things' || card?.kind === 'places'
      ? ws.scenes.flatMap((s, i) => {
          const scene = sceneLabel(t, i, s.title)
          const shots = (of: number[]): string => of.map((n) => t('file.shot', { n })).join(' · ')
          return [
            ...(s.states ?? [])
              .filter((x) => x.name === card.name)
              .map((x) => ({
                who: [scene, ...(x.shots ? [shots(x.shots)] : [])].join(' · '),
                acting: { does: x.state, feels: stateHint(t, x) },
              })),
            ...(s.acting ?? [])
              .filter((a) => a.does.includes(card.name!))
              .map((a) => ({ who: `${scene} · ${shots([a.shot])} · ${a.name}`, acting: { does: a.does, feels: '' } })),
          ]
        })
      : []

  // What it was generated from, and what was made from it since.
  const [from, setFrom] = useState<string[]>([])
  const [into, setInto] = useState<string[]>([])
  const [notOpened, open] = useOpenLink()
  const root = ws.project.root
  useEffect(() => {
    if (!root || !path) return
    void bridge.madeFrom(root, path).then(setFrom)
    void bridge.madeFiles(root).then((files) => setInto(files.filter((f) => f.from?.includes(path) && !isCheck(f.path)).map((f) => f.path)))
  }, [root, path])
  const shows = asset && media === 'image' ? pictured(ws, asset) : null
  const base = shows !== null && path !== undefined && baseOf(ws, shows) === path
  const state = shows !== null && asset?.state ? stateOf(ws, shows, asset.state) : undefined

  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null)
  const [now, setNow] = useState(0)
  const [ratio, setRatio] = useState(16 / 9)
  const [text, setText] = useState('')
  const plays = media === 'video' || media === 'audio'
  // Pictures of the library keep their notes by the library's id, whichever file stands behind it.
  const on = (place: { x: number; y: number } | { quote: string } | null): AnnotationOn =>
    asset && (media === 'image' || !path)
      ? { kind: 'image', assetId: asset.id, x: 0.5, y: 0.5, ...place }
      : { kind: 'file', path: path!, ...place, ...(plays ? { seconds: Math.round((player.current?.currentTime ?? 0) * 10) / 10 } : {}) }
  const say = (): void => {
    if (!text.trim()) return
    onSay(on(null), text)
    setText('')
  }

  const notes = ws.annotations.filter((a) =>
    a.on.kind === 'image' ? a.on.assetId === asset?.id : a.on.kind === 'file' && [a.on.path, a.on.page].some((p) => p?.normalize() === path?.normalize()),
  )
  // A pin on a video stands there around its moment only.
  const pins = notes.filter(
    (a) => 'x' in a.on && a.on.x !== undefined && (media === 'image' || (a.on.kind === 'file' && Math.abs((a.on.seconds ?? 0) - now) < 0.5)),
  )
  // Notes on words of a text show at the words.
  const listed = notes.filter((a) => !(a.on.kind === 'file' && a.on.quote))
  // The newest note comes into view.
  const noteList = useRef<HTMLDivElement>(null)
  useEffect(() => {
    noteList.current?.scrollTo({ top: noteList.current.scrollHeight })
  }, [listed.length])
  useEffect(() => {
    const asked = notes.find((a) => highlight.has(a.id))?.on
    if (asked?.kind === 'file' && asked.seconds !== undefined && player.current) player.current.currentTime = asked.seconds
  }, [highlight])

  const point = async (e: MouseEvent<HTMLElement>): Promise<void> => {
    const at = { x: e.clientX, y: e.clientY }
    const b = e.currentTarget.getBoundingClientRect()
    player.current?.pause()
    const place = on({ x: (at.x - b.left) / b.width, y: (at.y - b.top) / b.height })
    const shown = media === 'video' ? await shownMoment(b, at, `${title} ${player.current!.currentTime.toFixed(1)}s`) : []
    onAnnotate(place, at, { shown })
  }

  const placeholder = plays
    ? t(media === 'video' ? 'file.pointAt' : 'file.sayAt', { seconds: now.toFixed(1) })
    : t(media === 'image' ? 'image.sayPlaceholder' : media === 'page' ? 'file.sayPage' : 'file.sayText')
  const tick = (): void => {
    const seconds = player.current?.currentTime ?? 0
    moments.set(address, seconds)
    setNow(seconds)
  }
  const clock = { onTimeUpdate: tick, onSeeked: tick }
  const resume = (): void => {
    const left = moments.get(address)
    if (left) player.current!.currentTime = left
  }
  const list = (
    <div className="file-notes" ref={noteList}>
      {listed.map((a) => (
        <button
          key={a.id}
          className={`file-note${pinOf(ws, a).done ? ' done' : ''}${highlight.has(a.id) ? ' highlighted' : ''}`}
          data-testid="file-note"
          onClick={() => {
            if (a.on.kind === 'file' && a.on.seconds !== undefined && player.current) player.current.currentTime = a.on.seconds
            onPin(a)
          }}
        >
          <span className="note-number">{pinOf(ws, a).number}</span>
          {a.on.kind === 'file' && a.on.seconds !== undefined && <span className="hint">{t('file.seconds', { seconds: a.on.seconds.toFixed(1) })}</span>}
          <span>{a.text}</span>
        </button>
      ))}
    </div>
  )
  // The note on all of it. Writing one holds the moment it is about.
  const line = {
    className: 'picture-say',
    'data-testid': 'image-say',
    value: text,
    placeholder,
    onFocus: () => player.current?.pause(),
    onChange: (e: ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
      e.preventDefault()
      say()
    },
  }
  return (
    <Dialog
      title={title}
      testId="file-dialog"
      className={media === 'audio' ? 'picture-dialog' : 'picture-dialog with-side'}
      onClose={close}
      back={back && { label: t('file.back'), go: back }}
    >
      {problem ? (
        <p>{t(problem)}</p>
      ) : (
        <div className={`picture-review${media === 'page' ? ' page-review' : ''}`}>
          {media === 'page' ? (
            <PageFile
              key={path}
              ws={ws}
              path={path!}
              title={title}
              t={t}
              notes={notes}
              highlight={highlight}
              onAnnotate={onAnnotate}
              onPin={onPin}
              onLink={open}
            />
          ) : media === 'text' ? (
            <FileText
              key={url}
              text={'text' in viewed ? (viewed.text ?? '') : ''}
              plain={!/\.md$/i.test(path!)}
              line={'line' in viewed ? viewed.line : undefined}
              notes={notes}
              ws={ws}
              t={t}
              highlight={highlight}
              onAnnotate={(quote, at) => onAnnotate(on({ quote }), at, { quote })}
              onPin={onPin}
            />
          ) : media === 'audio' ? (
            <audio className="file-sound" ref={player} src={url} controls onLoadedMetadata={resume} {...clock} />
          ) : (
            <div className={`picture${media === 'video' ? ' picture-video' : ''}`}>
              <div className="picture-fit" style={{ aspectRatio: ratio, width: `min(100cqw, 100cqh * ${ratio})` }}>
                {media === 'image' ? (
                  <img src={url} alt={title} onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight || 16 / 9)} />
                ) : (
                  // Taller than its picture, so that its controls stand below it and all of the picture can be pointed at.
                  <video
                    ref={player}
                    src={url}
                    controls
                    onLoadedMetadata={(e) => {
                      setRatio(e.currentTarget.videoWidth / e.currentTarget.videoHeight || 16 / 9)
                      resume()
                    }}
                    {...clock}
                  />
                )}
                <div className="picture-points" data-testid="picture-points" onClick={(e) => void point(e)}>
                  {pins.map((a) => (
                    <Pin key={a.id} pin={pinOf(ws, a)} lit={highlight.has(a.id)} onOpen={onPin} />
                  ))}
                </div>
              </div>
            </div>
          )}
          {/* Beside the file, so that its size does not change with the notes. */}
          <div className="picture-side">
            <div>
              <div className="file-infos">
                {/* A film they gave can be gone by in how it is shot. */}
                {media === 'video' && path?.startsWith('assets/originals/') && (
                  <button
                    className="file-info"
                    data-testid="shoot-like"
                    onClick={() => {
                      onAsk(t('apart.like.ask', { name: title, path }))
                      close()
                    }}
                  >
                    <span>{t('apart.like')}</span>
                  </button>
                )}
                {card && card.versions.length > 1 && (
                  <Info
                    testId="file-versions"
                    label={`${t('viewer.version', { version: card.versions.length - card.versions.indexOf(asset!) })} · ${t('file.versions', { n: card.versions.length })}`}
                    begins={looked.choosing}
                  >
                    <div>
                      {card.versions.map((a, i) => (
                        <button
                          key={a.id}
                          className={a === asset ? 'on' : ''}
                          title={a.label}
                          onClick={() => {
                            if (a === asset) return
                            looked.choosing.current = true
                            looked.show({ assetId: a.id })
                          }}
                        >
                          <Cover asset={a} />
                          <small>{t('viewer.version', { version: card.versions.length - i })}</small>
                        </button>
                      ))}
                    </div>
                  </Info>
                )}
                {base ? (
                  <Info testId="file-role" label={t('file.base')}>
                    <span>{t('file.baseHint')}</span>
                  </Info>
                ) : (
                  asset?.state && (
                    <Info testId="file-role" label={t('file.state', { state: asset.state })}>
                      <b>{t('file.state', { state: asset.state })}</b>
                      {state && <span>{stateHint(t, state)}</span>}
                    </Info>
                  )
                )}
                {!base && shows !== null && asset?.step !== 'ready' && <span className="hint">{t('file.notInUse')}</span>}
                {card?.kind === 'characters' && (
                  <Info testId="character" label={t('file.voice')}>
                    {voice ? <audio src={voice.url!} controls preload="metadata" /> : <span className="hint">{t('file.noVoice')}</span>}
                  </Info>
                )}
                {acting.length > 0 && (
                  <Info testId="file-acting" label={t('file.actingShort')} count={acting.length} caption={t('file.acting')}>
                    {acting.map(({ scene, a }) => (
                      <ActingLine key={`${scene}-${a.shot}`} who={`${scene} · ${t('file.shot', { n: a.shot })}`} acting={a} />
                    ))}
                  </Info>
                )}
                {way.length > 0 && (
                  <Info testId="way" label={t('file.wayShort')} count={way.length} caption={t('file.way')}>
                    {way.map((x, i) => (
                      <ActingLine key={i} {...x} />
                    ))}
                  </Info>
                )}
                {usedIn.length > 0 && (
                  <Info testId="file-used-in" label={t('file.usedIn')} count={usedIn.length}>
                    {usedIn.map((scene) => (
                      <span key={scene}>{scene}</span>
                    ))}
                  </Info>
                )}
                {(
                  [
                    ['made-from', 'file.madeFrom', from],
                    ['made-into', 'file.madeInto', into],
                  ] as const
                ).map(
                  ([id, called, files]) =>
                    files.length > 0 && (
                      <Info key={id} testId={id} label={t(called)} count={files.length}>
                        {files.map((source) => {
                          const kind = viewedAs(source)
                          return (
                            <FileChip
                              key={source}
                              file={{
                                id: source,
                                name: madeName(t, source),
                                kind: !kind || kind === 'text' || kind === 'page' ? 'file' : kind,
                                url: fileAddress(source),
                              }}
                              onOpen={() => open(source.split('/').map(encodeURIComponent).join('/'))}
                            />
                          )
                        })}
                        {notOpened && <span className="hint">{t(notOpened)}</span>}
                      </Info>
                    ),
                )}
              </div>
              {list}
              <textarea {...line} />
              <button className="primary" data-testid="file-send" disabled={!text.trim()} onClick={say}>
                {t('annotation.send')}
              </button>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  )
}

// What there is to know of the file, one button each beside it, so that the notes keep their room: a click opens it.
function Info({
  testId,
  label,
  count,
  caption,
  begins,
  children,
}: {
  testId: string
  label: string
  count?: number
  caption?: string
  // Opens with the dialog where it was open for the file before.
  begins?: { current: boolean }
  children: ReactNode
}): JSX.Element {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!begins?.current) return
    begins.current = false
    box.current!.showPopover({ source: button.current! })
    box.current!.querySelector('.on')?.scrollIntoView({ block: 'nearest' })
  }, [])
  return (
    <>
      <button ref={button} className="file-info" data-testid={`${testId}-open`} popoverTarget={id}>
        <span>{label}</span>
        {count !== undefined && <span className="hint">{count}</span>}
        <ChevronDown />
      </button>
      <div ref={box} id={id} popover="auto" className={`menu file-info-box ${testId}`} data-testid={testId}>
        {caption && <b>{caption}</b>}
        {children}
      </div>
    </>
  )
}

// Says on each element which line of the text it begins at, for a link to a line.
type Tree = { position?: { start: { line: number } }; properties?: Record<string, unknown>; children?: Tree[] }
const withLines =
  () =>
  (tree: Tree): void => {
    if (tree.position && tree.properties) tree.properties['dataLine'] = tree.position.start.line
    tree.children?.forEach(withLines())
  }

function FileText({
  text,
  plain,
  line,
  notes,
  ws,
  t,
  highlight,
  onAnnotate,
  onPin,
}: {
  text: string
  plain: boolean
  line: number | undefined
  notes: Annotation[]
  ws: Workspace
  t: Translate
  highlight: ReadonlySet<string>
  onAnnotate(quote: string, at: { x: number; y: number }): void
  onPin(a: Annotation): void
}): JSX.Element {
  const links = useLinks(t)
  const box = useRef<HTMLDivElement>(null)
  const marks = useMemo(
    () =>
      notes.flatMap((a): TextMark[] =>
        a.on.kind === 'file' && a.on.quote ? [{ id: a.id, quote: a.on.quote, done: pinOf(ws, a).done, onOpen: () => onPin(a) }] : [],
      ),
    [ws.annotations, ws.tasks],
  )
  useEffect(() => {
    if (!line || !box.current) return
    const at = [...box.current.querySelectorAll<HTMLElement>('[data-line]')].findLast((el) => Number(el.dataset['line']) <= line)
    if (at) box.current.scrollTop = at.offsetTop - box.current.offsetTop
  }, [line])
  return (
    <Notable
      host={box}
      className={`file-text markdown${plain ? ' plain' : ''}`}
      data-testid="file-text"
      marks={marks}
      shown={highlight}
      t={t}
      onAnnotate={(note, at) => onAnnotate(note.quote, at)}
    >
      {plain ? text : <ChatMarkdown links={links} text={text} rehypePlugins={[withLines]} />}
    </Notable>
  )
}
