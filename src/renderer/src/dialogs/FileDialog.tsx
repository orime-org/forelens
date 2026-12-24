import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { viewedAs, type LinkedFile } from '../../../shared/made-files.js'
import { fileAddress, fileOf } from '../../../shared/workspace/pictures.js'
import type { Annotation, AnnotationOn, Asset } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import { nameOf, pinOf, type Workspace } from '../app/workspace.js'
import { Notable, type TextMark } from '../script/Notable.js'
import { ChatMarkdown, useLinks } from '../workspace/AgentPanel.js'
import { madeName } from '../workspace/MadeFiles.js'
import { Pin } from '../workspace/Pin.js'
import { SAMPLE_ESTIMATES } from '../sample/project.js'
import { Dialog } from './Dialog.js'

// What is open: a file of the library, or any other file of the project folder. One that is gone says so.
export type Viewed = { assetId: string } | (LinkedFile & { problem?: string })

interface Props {
  ws: Workspace
  viewed: Viewed
  t: Translate
  onClose(): void
  onAnnotate(on: AnnotationOn, at: { x: number; y: number }, quote?: string): void
  onSay(on: AnnotationOn, text: string): void
  onPin(annotation: Annotation): void
  // Annotation ids lit for a few seconds after Take a look.
  highlight: ReadonlySet<string>
}

const projectFile = (a: Asset | undefined): string | undefined => (a?.url?.startsWith('forelens-file:') ? fileOf(a.url).normalize() : undefined)

// A picture, video, sound or text of the project, with the notes on it: on a picture they are pinned to a point, in a
// video or sound to a moment, in a text to words. The line below the file takes a note on all of it.
export function FileDialog({ ws, viewed, t, onClose, onAnnotate, onSay, onPin, highlight }: Props): JSX.Element {
  const asset = 'assetId' in viewed ? ws.assets.find((a) => a.id === viewed.assetId)! : ws.assets.find((a) => projectFile(a) === viewed.path.normalize())
  const path = 'assetId' in viewed ? projectFile(asset) : viewed.path
  const media = asset?.media ?? viewedAs(path!)
  // Written over, a file has the same address: the time makes the window read it again.
  const [opened] = useState(() => Date.now())
  const url = path ? `${fileAddress(path)}?at=${opened}` : (asset?.url ?? '')
  const title = asset ? (asset.owner ? `${nameOf(ws, asset.owner)} · ${asset.label}` : asset.label) : madeName(t, path!)
  const problem = 'problem' in viewed ? viewed.problem : undefined

  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null)
  const [now, setNow] = useState(0)
  const [ratio, setRatio] = useState(16 / 9)
  const [text, setText] = useState('')
  const plays = media === 'video' || media === 'audio'
  // Pictures of the library keep their notes by the library's id, whichever file stands behind it.
  const on = (place: { x: number; y: number } | { quote: string } | null): AnnotationOn =>
    asset && (media === 'image' || !path) ? { kind: 'image', assetId: asset.id, x: 0.5, y: 0.5, ...place } : { kind: 'file', path: path!, ...place, ...(plays ? { seconds: Math.round((player.current?.currentTime ?? 0) * 10) / 10 } : {}) }
  const say = (): void => {
    if (!text.trim()) return
    onSay(on(null), text)
    setText('')
  }

  const notes = ws.annotations.filter((a) => (a.on.kind === 'image' ? a.on.assetId === asset?.id : a.on.kind === 'file' && a.on.path.normalize() === path?.normalize()))
  const pins = notes.filter((a) => media === 'image' && 'x' in a.on && a.on.x !== undefined)
  // Notes with no point or words to show them at stand under the file.
  const listed = notes.filter((a) => !pins.includes(a) && !(a.on.kind === 'file' && a.on.quote))
  useEffect(() => {
    const asked = notes.find((a) => highlight.has(a.id))?.on
    if (asked?.kind === 'file' && asked.seconds !== undefined && player.current) player.current.currentTime = asked.seconds
  }, [highlight])

  const placeholder = plays ? t('file.sayAt', { seconds: now.toFixed(1) }) : t(media === 'image' ? 'image.sayPlaceholder' : 'file.sayText')
  const clock = { onTimeUpdate: () => setNow(player.current?.currentTime ?? 0), onSeeked: () => setNow(player.current?.currentTime ?? 0) }
  return (
    <Dialog
      title={title}
      testId="file-dialog"
      className="picture-dialog"
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose}>{t('dialog.close')}</button>
          {!problem && (
            <button className="primary" data-testid="file-send" disabled={!text.trim()} onClick={say}>
              {t(media === 'image' ? 'image.redraw' : 'annotation.send')}{media === 'image' && ws.project.source === 'sample' && ` · ${t('inspector.about', { amount: t('money.usd', { amount: SAMPLE_ESTIMATES.imageUsd.toFixed(2) }) })}`}
            </button>
          )}
        </>
      }
    >
      {problem ? (
        <p>{t(problem)}</p>
      ) : media === 'text' ? (
        <FileText key={url} text={'text' in viewed ? (viewed.text ?? '') : ''} plain={!/\.md$/i.test(path!)} line={'line' in viewed ? viewed.line : undefined} notes={notes} ws={ws} t={t} highlight={highlight} onAnnotate={(quote, at) => onAnnotate(on({ quote }), at, quote)} onPin={onPin} />
      ) : (
        <div className={`picture${media === 'image' ? '' : ` picture-${media}`}`}>
          {media === 'image' && (
            <div
              className="picture-fit"
              style={{ aspectRatio: ratio, [ratio >= 16 / 9 ? 'width' : 'height']: '100%' }}
              onClick={(e) => {
                const b = e.currentTarget.getBoundingClientRect()
                onAnnotate(on({ x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height }), { x: e.clientX, y: e.clientY })
              }}
            >
              <img src={url} alt={title} onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight || 16 / 9)} />
              {pins.map((a) => (
                <Pin key={a.id} pin={pinOf(ws, a)} lit={highlight.has(a.id)} onOpen={onPin} />
              ))}
            </div>
          )}
          {media === 'video' && <video ref={player} src={url} controls {...clock} />}
          {media === 'audio' && <audio ref={player} src={url} controls {...clock} />}
        </div>
      )}
      {listed.length > 0 && (
        <div className="file-notes">
          {listed.map((a) => (
            <button key={a.id} className={`file-note${highlight.has(a.id) ? ' highlighted' : ''}`} data-testid="file-note" onClick={() => onPin(a)}>
              {a.on.kind === 'file' && a.on.seconds !== undefined && <span className="hint">{t('file.seconds', { seconds: a.on.seconds.toFixed(1) })}</span>}
              <span>{a.text}</span>
            </button>
          ))}
        </div>
      )}
      {/* Writing a note holds the moment it is about. */}
      {!problem && <input className="picture-say" data-testid="image-say" value={text} placeholder={placeholder} onFocus={() => player.current?.pause()} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && say()} />}
    </Dialog>
  )
}

// Says on each element which line of the text it begins at, for a link to a line.
type Tree = { position?: { start: { line: number } }; properties?: Record<string, unknown>; children?: Tree[] }
const withLines = () => (tree: Tree): void => {
  if (tree.position && tree.properties) tree.properties['dataLine'] = tree.position.start.line
  tree.children?.forEach(withLines())
}

function FileText({ text, plain, line, notes, ws, t, highlight, onAnnotate, onPin }: { text: string; plain: boolean; line: number | undefined; notes: Annotation[]; ws: Workspace; t: Translate; highlight: ReadonlySet<string>; onAnnotate(quote: string, at: { x: number; y: number }): void; onPin(a: Annotation): void }): JSX.Element {
  const links = useLinks(t)
  const box = useRef<HTMLDivElement>(null)
  const marks = useMemo(() => notes.flatMap((a): TextMark[] => (a.on.kind === 'file' && a.on.quote ? [{ id: a.id, quote: a.on.quote, done: pinOf(ws, a).done, onOpen: () => onPin(a) }] : [])), [ws.annotations, ws.tasks])
  useEffect(() => {
    if (!line || !box.current) return
    const at = [...box.current.querySelectorAll<HTMLElement>('[data-line]')].findLast((el) => Number(el.dataset['line']) <= line)
    if (at) box.current.scrollTop = at.offsetTop - box.current.offsetTop
  }, [line])
  return (
    <Notable host={box} className={`file-text markdown${plain ? ' plain' : ''}`} data-testid="file-text" marks={marks} shown={highlight} t={t} onAnnotate={(note, at) => onAnnotate(note.quote, at)}>
      {plain ? text : <ChatMarkdown links={links} text={text} rehypePlugins={[withLines]} />}
    </Notable>
  )
}
