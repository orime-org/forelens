import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import type { Asset, Attachment } from '../../../shared/workspace/records.js'
import { sceneLabel, type Translate } from '../i18n.js'
import type { Workspace } from '../app/workspace.js'
import { useKeptPlace } from './kept-place.js'
import { LIBRARY_KINDS, libraryCards, scenesOf, type LibraryCard, type LibraryKind } from '../app/library.js'
import { attachmentsFrom, FILE_ICON } from '../app/files.js'
import { FILM_STYLES } from '../../../shared/film-styles.js'
import { SHOT_LIBRARY } from '../../../shared/shot-library.js'
import { WEAR, type WearShelf } from '../../../shared/wear.js'
import { ShotGallery, type Retake } from './ShotGallery.js'
import { StyleGallery } from './StyleGallery.js'
import { WearGallery } from './WearGallery.js'

// With everything on show, a kind shows its newest and leads to the rest.
const FIRST = 12

interface Props {
  ws: Workspace
  t: Translate
  dropping: boolean
  onAdd(files: Attachment[]): void
  onClose(): void
  onOpen(assetId: string): void
  // The shot of the film the library was opened for, to film it another way.
  retake: Retake | null
  // What the user asks of the director about a style or a shot.
  onAsk(text: string): void
}

// Everything the film is made from, over the whole main area with the chat beside it: the kinds at the left, a card for
// each person, place, thing and file.
export function AssetLibrary({ ws, t, dropping, onAdd, onClose, onOpen, retake: openedFor, onAsk }: Props): JSX.Element {
  const picker = useRef<HTMLInputElement>(null)
  const [kind, setKind] = useState<LibraryKind | 'all' | 'styles' | 'shots' | WearShelf>(openedFor ? 'shots' : 'all')
  const list = useKeptPlace(kind)
  const [retake, setRetake] = useState(openedFor)
  const files = kind !== 'styles' && kind !== 'shots' && kind !== 'costume' && kind !== 'hair'
  const [query, setQuery] = useState('')
  const [sceneId, setSceneId] = useState('')

  const cards = useMemo(() => libraryCards(ws, t), [ws.assets, ws.agents, ws.scenes, t])
  const found = useMemo(() => {
    const words = query.trim().toLowerCase()
    return cards.filter((c) => c.title.toLowerCase().includes(words) && (sceneId === '' || scenesOf(ws, c, t).includes(sceneId)))
  }, [cards, query, sceneId, ws.script])

  const section = (k: LibraryKind): JSX.Element | null => {
    const all = found.filter((c) => c.kind === k)
    if (all.length === 0) return null
    const made = all.filter((c) => c.versions.length > 0)
    const missing = all.filter((c) => c.versions.length === 0)
    return (
      <section key={k} className={`library-${k}`} data-testid={`assets-${k}`}>
        <h4>
          {t(`assets.${k}`)} <small>{all.length}</small>
        </h4>
        <div className="library-grid">
          {(kind === 'all' ? made.slice(0, FIRST) : made).map((c) => (
            <Card key={c.key} card={c} t={t} onOpen={onOpen} />
          ))}
        </div>
        {kind === 'all' && made.length > FIRST && (
          <button data-testid={`assets-more-${k}`} onClick={() => setKind(k)}>
            {t('assets.more', { n: made.length })}
          </button>
        )}
        {missing.length > 0 && (
          <details className="library-missing" data-testid={`assets-missing-${k}`}>
            <summary>{t('assets.missing', { n: missing.length })}</summary>
            <p>
              {missing.map((c) => (
                <span key={c.key}>{c.title}</span>
              ))}
            </p>
          </details>
        )}
      </section>
    )
  }

  return (
    <div className={`library${dropping ? ' dropping' : ''}`} data-testid="asset-library" data-drop="assets">
      <div className="library-bar">
        {/* The styles, shots, costumes and hairstyles that come with ForeLens belong to no scene. */}
        {files && <input type="search" data-testid="assets-search" placeholder={t('assets.search')} value={query} onChange={(e) => setQuery(e.target.value)} />}
        {files && (
          <select data-testid="assets-scene" value={sceneId} onChange={(e) => setSceneId(e.target.value)}>
            <option value="">{t('assets.anyScene')}</option>
            {ws.scenes.map((s, i) => (
              <option key={s.id} value={s.id}>
                {t('assets.inScene', { scene: sceneLabel(t, i, s.title) })}
              </option>
            ))}
          </select>
        )}
        <span className="sp" />
        {files && (
          <button title={t('assets.drop')} onClick={() => picker.current?.click()}>
            {t('assets.pick')}
          </button>
        )}
        <input ref={picker} type="file" multiple hidden onChange={(e) => onAdd(attachmentsFrom([...(e.target.files ?? [])]))} />
        <button data-testid="assets-back" onClick={onClose}>
          {t('assets.back')}
        </button>
      </div>
      <nav className="library-kinds">
        {(['all', ...LIBRARY_KINDS] as const).map((k) => (
          <button key={k} data-testid={`assets-kind-${k}`} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
            {t(`assets.${k}`)}
            <span>{k === 'all' ? found.length : found.filter((c) => c.kind === k).length}</span>
          </button>
        ))}
        <button data-testid="assets-kind-styles" className={`library-styles${kind === 'styles' ? ' on' : ''}`} onClick={() => setKind('styles')}>
          {t('assets.styles')}
          <span>{FILM_STYLES.length}</span>
        </button>
        <button data-testid="assets-kind-shots" className={kind === 'shots' ? 'on' : ''} onClick={() => setKind('shots')}>
          {t('assets.shots')}
          <span>{SHOT_LIBRARY.length}</span>
        </button>
        {(['costume', 'hair'] as const).map((shelf) => (
          <button key={shelf} data-testid={`assets-kind-${shelf}s`} className={kind === shelf ? 'on' : ''} onClick={() => setKind(shelf)}>
            {t(shelf === 'costume' ? 'assets.costumes' : 'assets.hair')}
            <span>{WEAR[shelf].all.length}</span>
          </button>
        ))}
      </nav>
      <div className="library-body" ref={list}>
        {kind === 'styles' ? (
          <StyleGallery t={t} onAsk={onAsk} />
        ) : kind === 'shots' ? (
          <ShotGallery ws={ws} t={t} retake={retake} onRetake={setRetake} onAsk={onAsk} />
        ) : kind === 'costume' || kind === 'hair' ? (
          <WearGallery
            key={kind}
            shelf={kind}
            t={t}
            people={[
              ...new Set([
                ...ws.agents.filter((a) => a.template === 'actor').map((a) => a.name),
                ...cards.filter((c) => c.kind === 'characters').map((c) => c.title),
              ]),
            ]}
            onAsk={onAsk}
          />
        ) : cards.length === 0 ? (
          <p className="none">
            {t('assets.empty')} · {t('assets.drop')}
          </p>
        ) : found.length === 0 || (kind !== 'all' && !found.some((c) => c.kind === kind)) ? (
          <p className="none">{t('assets.notFound')}</p>
        ) : (
          (kind === 'all' ? LIBRARY_KINDS : [kind]).map(section)
        )}
      </div>
    </div>
  )
}

// A card shows the base picture, which the others are drawn from, else the newest.
function Card({ card, t, onOpen }: { card: LibraryCard; t: Translate; onOpen(assetId: string): void }): JSX.Element {
  const newest = card.versions[0]!
  const cover = card.versions.find((a) => a.base) ?? newest
  const n = card.versions.length
  return (
    <button className="library-card" data-testid={`asset-${newest.id}`} title={card.title} onClick={() => cover.url && onOpen(cover.id)}>
      <span className="library-picture">
        <Cover asset={cover} />
      </span>
      <b>{card.title}</b>
      <small>{n > 1 && t(card.kind === 'places' ? 'assets.views' : 'assets.versions', { n })}</small>
    </button>
  )
}

// What a file looks like in a list. A video is read only once its place comes near the view, as pictures are.
export function Cover({ asset: { url, media } }: { asset: Asset }): JSX.Element {
  const box = useRef<HTMLSpanElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (!box.current) return
    const seen = new IntersectionObserver(([entry]) => setNear(entry!.isIntersecting), { rootMargin: '200px' })
    seen.observe(box.current)
    return () => seen.disconnect()
  }, [])
  if (url && media === 'image') return <img src={url} alt="" loading="lazy" decoding="async" />
  if (url && media === 'video') return <span ref={box}>{near && <video src={url} muted preload="metadata" />}</span>
  const Icon = FILE_ICON[url && (media === 'audio' || media === 'model') ? media : 'file']
  return <Icon />
}
