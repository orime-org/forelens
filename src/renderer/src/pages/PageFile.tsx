import { useEffect, useRef, useState, type JSX } from 'react'
import type { Annotation, AnnotationOn, Attachment } from '../../../shared/workspace/records.js'
import type { Box, FromPage, PageNotes, PagePlace, ToPage } from '../../../shared/page-bridge.js'
import type { Translate } from '../i18n.js'
import { shownMoment } from '../app/shown-moment.js'
import { madeName } from '../app/made-name.js'
import { pinOf, type Workspace } from '../app/workspace.js'
import { bridge } from '../bridge.js'
import { Pin } from '../workspace/Pin.js'

interface Props {
  ws: Workspace
  path: string
  title: string
  t: Translate
  notes: Annotation[]
  highlight: ReadonlySet<string>
  onAnnotate(on: AnnotationOn, at: { x: number; y: number }, extra: { shown?: Attachment[] }): void
  onPin(annotation: Annotation): void
  onLink(href: string): void
}

const NOTHING_PLACED: Record<string, PagePlace> = {}

// A page an agent wrote for the user to read, kept as a file of the project: words can be selected and pictures and
// videos pointed at for a note. When the agent writes it again, what is open shows it. The page runs apart from the
// window (src/main/agent-pages.ts) and says what happens in it (src/shared/page-bridge.ts).
export function PageFile({ ws, path, title, t, notes, highlight, onAnnotate, onPin, onLink }: Props): JSX.Element {
  const root = ws.project.root!
  const frame = useRef<HTMLIFrameElement>(null)
  const [html, setHtml] = useState<string | null>(null)
  const [address, setAddress] = useState<string | null>(null)
  const [words, setWords] = useState<(FromPage & { forelens: 'selected' })['words']>(null)
  const [player, setPlayer] = useState<(FromPage & { forelens: 'player' })['player']>(null)
  const [places, setPlaces] = useState(NOTHING_PLACED)

  useEffect(() => {
    let gone = false
    const read = (): void =>
      void bridge.readProjectFile(root, path).then(
        (bytes) => !gone && setHtml(new TextDecoder().decode(bytes)),
        () => {},
      )
    read()
    const timer = setInterval(read, 2000)
    return () => {
      gone = true
      clearInterval(timer)
    }
  }, [root, path])
  useEffect(() => {
    let live = true
    if (html !== null) void bridge.showPage(`${ws.project.id}/${path}`, html, path).then((url) => live && setAddress(url))
    return () => {
      live = false
    }
  }, [ws.project.id, path, html])

  const told: PageNotes = {
    words: notes.flatMap((a) => (a.on.kind === 'file' && a.on.quote ? [{ id: a.id, quote: a.on.quote, done: pinOf(ws, a).done }] : [])),
    points: notes.flatMap((a) =>
      a.on.kind === 'file' && a.on.x !== undefined && a.on.y !== undefined
        ? [{ id: a.id, file: a.on.path, x: a.on.x, y: a.on.y, ...(a.on.seconds === undefined ? {} : { seconds: a.on.seconds }) }]
        : [],
    ),
  }
  const tell = (message: ToPage): void => frame.current?.contentWindow?.postMessage(message, '*')
  const goTo = (): void => {
    const asked = notes.find((a) => highlight.has(a.id))
    if (asked) tell({ forelens: 'go-to', id: asked.id })
  }
  const ready = (): void => {
    setWords(null)
    setPlayer(null)
    tell({ forelens: 'notes', notes: told })
    goTo()
  }
  const toldKey = JSON.stringify(told)
  useEffect(() => tell({ forelens: 'notes', notes: told }), [toldKey])
  useEffect(goTo, [highlight])

  const inWindow = (at: { x: number; y: number }): { x: number; y: number } => {
    const box = frame.current!.getBoundingClientRect()
    return { x: box.left + at.x, y: box.top + at.y }
  }
  // A note on a moment of what plays takes that picture along, when there is one.
  const noteMoment = (file: string, place: { x: number; y: number }, seconds: number, at: { x: number; y: number }, box: Box | null): void => {
    const on: AnnotationOn = { kind: 'file', path: file, page: path, ...place, seconds }
    if (!box) return onAnnotate(on, at, {})
    const corner = inWindow(box)
    void shownMoment(new DOMRect(corner.x, corner.y, box.width, box.height), at, `${madeName(t, file)} ${seconds.toFixed(1)}s`).then((shown) =>
      onAnnotate(on, at, { shown }),
    )
  }
  const hear = (message: FromPage): void => {
    if (message.forelens === 'selected') setWords(message.words)
    if (message.forelens === 'player') setPlayer(message.player)
    if (message.forelens === 'placed') setPlaces(message.places)
    if (message.forelens === 'open') onLink(message.href)
    if (message.forelens === 'mark') {
      const note = notes.find((a) => a.id === message.id)
      if (note) onPin(note)
    }
    if (message.forelens === 'pointed') {
      const { file, x, y, seconds, box } = message
      const at = inWindow(message.at)
      if (seconds === undefined) onAnnotate({ kind: 'file', path: file, page: path, x, y }, at, {})
      else noteMoment(file, { x, y }, seconds, at, box)
    }
  }
  const latest = useRef(hear)
  latest.current = hear
  useEffect(() => {
    const listen = (e: MessageEvent<FromPage>): void => {
      if (e.source === frame.current?.contentWindow && e.data) latest.current(e.data)
    }
    window.addEventListener('message', listen)
    return () => window.removeEventListener('message', listen)
  }, [])

  return (
    <div className="page-file" data-testid="page-file">
      {address && (
        <iframe key={address} ref={frame} onLoad={ready} title={title} sandbox="allow-scripts allow-same-origin allow-forms" allow="fullscreen" src={address} />
      )}
      {notes.map((a) => {
        const at = places[a.id]
        return at && <Pin key={a.id} pin={pinOf(ws, a)} lit={highlight.has(a.id)} at={at} onOpen={onPin} />
      })}
      {player && player.box.y > 0 && (
        <button
          className="selection-note on-page primary"
          data-testid="player-annotate"
          style={{ left: player.box.x + player.box.width, top: Math.max(player.box.y, 36) }}
          onClick={() => {
            const { file, seconds, box, picture } = player
            noteMoment(file, { x: 1, y: 0 }, seconds, inWindow({ x: box.x + box.width, y: box.y }), picture ? box : null)
            setPlayer(null)
          }}
        >
          {t('annotation.selection')}
        </button>
      )}
      {words && words.box.y + words.box.height > 0 && (
        <button
          className="selection-note on-page primary"
          data-testid="selection-annotate"
          style={{ left: words.box.x, top: Math.max(words.box.y, 36) }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const box = frame.current!.getBoundingClientRect()
            onAnnotate({ kind: 'file', path, quote: words.quote }, { x: box.left + words.box.x, y: box.top + words.box.y + words.box.height }, {})
            setWords(null)
          }}
        >
          {t('annotation.selection')}
        </button>
      )}
    </div>
  )
}
