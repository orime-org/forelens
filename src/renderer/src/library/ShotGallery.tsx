import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { ChevronLeft } from 'lucide-react'
import { resolveSegments } from '../../../shared/edit-version.js'
import { SHOT_GROUPS, SHOT_LIBRARY, type LibraryShot } from '../../../shared/shot-library.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { sceneBundle } from '../app/media.js'
import type { Workspace } from '../app/workspace.js'
import { drawPlaced } from '../engine/cover.js'
import type { PlacedShot } from '../engine/shot-cameras.js'
import { sceneLabel, type Translate } from '../i18n.js'
import { useKeptPlace } from './kept-place.js'

// A shot of the final cut that is to be filmed another way.
export interface Retake {
  sceneId: string
  shotId: string
}
interface Seen {
  placed: PlacedShot
  pictures: string[]
}

const files = import.meta.glob<string>('../assets/shots/*.jpg', { eager: true, query: '?url', import: 'default' })
const PLACED = SHOT_LIBRARY.filter((s) => s.place).map((s) => s.id)
// The pictures of a large view, gone through from the beginning of the shot to its end.
const FLIPS = 16
const SMALL_FLIPS = 8

// The user's own shot filmed as each of these, filled in as they are drawn. Drawing waits while `paused`, and what is
// drawn stays.
function useFilmed(
  paused: boolean,
  bundle: SceneBundle | null,
  shotId: string | null,
  who: string,
  ids: string[],
  width: number,
  count: (placed: PlacedShot) => number,
): Record<string, Seen | null> {
  const [seen, setSeen] = useState<Record<string, Seen | null>>({})
  const drawn = useRef(new Set<string>())
  const key = ids.join()
  useEffect(() => {
    drawn.current = new Set()
    setSeen({})
  }, [bundle, shotId, who, key])
  useEffect(() => {
    const left = ids.filter((id) => !drawn.current.has(id))
    if (paused || !bundle || !shotId || left.length === 0) return
    let live = true
    void drawPlaced(bundle, shotId, left, { who: who || null }, { width, count }, (id, placed, pictures) => {
      if (!live) return false
      drawn.current.add(id)
      setSeen((all) => ({ ...all, [id]: placed && { placed, pictures } }))
      return true
    }).catch((error: unknown) => console.error(error))
    return () => {
      live = false
    }
  }, [paused, bundle, shotId, who, key])
  return seen
}

// The shots by name. Opened for one shot of the film, those that are a place for the camera are drawn from that very
// scene; the rest show an example. What the user picks goes to the director in their own words.
export function ShotGallery({
  ws,
  t,
  retake,
  onRetake,
  onAsk,
}: {
  ws: Workspace
  t: Translate
  retake: Retake | null
  onRetake(to: Retake | null): void
  onAsk(text: string): void
}): JSX.Element {
  const [shown, setShown] = useState<LibraryShot | null>(null)
  const page = useKeptPlace(shown ? null : 'all')
  const [who, setWho] = useState('')
  const cuts = useMemo(
    () =>
      ws.scenes.flatMap((s, i) => {
        const bundle = s.files && sceneBundle(ws, s.id, s.files.scene.finalCutId)
        if (!bundle) return []
        const seconds = (frame: number): string => (frame / bundle.fps).toFixed(1)
        return resolveSegments(bundle.cut, bundle.scene.lengthFrames).map((segment, n) => ({
          key: `${s.id}/${segment.shotId}`,
          sceneId: s.id,
          shotId: segment.shotId,
          bundle,
          place: t('shot.place', { scene: sceneLabel(t, i, s.title), n: n + 1, from: seconds(segment.startFrame), to: seconds(segment.endFrame) }),
        }))
      }),
    [ws.scenes, t],
  )
  const cut = cuts.find((c) => c.sceneId === retake?.sceneId && c.shotId === retake.shotId) ?? null
  const people = cut
    ? Object.entries(cut.bundle.scene.entities)
        .filter(([, e]) => e.kind === 'character')
        .map(([id]) => ({ id, name: cut.bundle.names[id] ?? id }))
    : []
  const of = people.some((p) => p.id === who) ? who : ''
  const bundle = cut?.bundle ?? null
  const all = useFilmed(shown !== null, bundle, cut?.shotId ?? null, of, PLACED, 320, (placed) => (placed.camera.moves ? SMALL_FLIPS : 1))
  const large = useFilmed(false, shown ? bundle : null, cut?.shotId ?? null, of, shown?.place ? [shown.id] : [], 960, (placed) =>
    placed.camera.moves ? FLIPS : 1,
  )
  const name = (id: string): string => t(`shot.${id}`)

  const choices = (
    <div className="shot-choices">
      <label>
        {t('shot.where')}
        <select
          data-testid="shot-where"
          value={cut?.key ?? ''}
          onChange={(e) => {
            const to = cuts.find((c) => c.key === e.target.value)
            onRetake(to ? { sceneId: to.sceneId, shotId: to.shotId } : null)
          }}
        >
          <option value="">{t('shot.whereAny')}</option>
          {cuts.map((c) => (
            <option key={c.key} value={c.key}>
              {c.place}
            </option>
          ))}
        </select>
      </label>
      {people.length > 1 && (
        <label>
          {t('shot.who')}
          <select data-testid="shot-who" value={of} onChange={(e) => setWho(e.target.value)}>
            <option value="">{t('shot.whoAuto')}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )

  if (shown) {
    const filmed = large[shown.id]
    const person = people.find((p) => p.id === of)?.name
    const values = { name: name(shown.id), place: cut?.place ?? '', who: person ?? '' }
    return (
      <div ref={page} className="style-shown" data-testid="shot-shown">
        <button data-testid="shot-back" onClick={() => setShown(null)}>
          <ChevronLeft />
          {t('shot.back')}
        </button>
        {filmed ? <Flip pictures={filmed.pictures} testId="shot-filmed" /> : <img src={files[`../assets/shots/${shown.id}.jpg`]} alt="" />}
        <h4>{name(shown.id)}</h4>
        <p>{t(`shot.${shown.id}.about`)}</p>
        {cut && shown.place && filmed === undefined && <p className="hint">{t('shot.drawing')}</p>}
        {filmed && filmed.placed.behind.length > 0 && <p className="hint">{t('shot.hidden', { names: hiding(filmed.placed, t) })}</p>}
        {choices}
        <div className="row-actions">
          <button
            className="primary"
            data-testid="shot-use"
            onClick={() => onAsk(!cut ? t('shot.use.askAny', values) : person ? t('shot.use.askOf', values) : t('shot.use.ask', values))}
          >
            {t('shot.use')}
          </button>
        </div>
      </div>
    )
  }
  return (
    <div ref={page} data-testid="shot-gallery">
      <div className="shot-head">
        {cut && <h4>{t('shot.for', { shot: cut.place })}</h4>}
        {cut && <p className="hint">{t('shot.forHint')}</p>}
        {choices}
      </div>
      {SHOT_GROUPS.map((group) => {
        const shots = SHOT_LIBRARY.filter((s) => s.group === group)
        return (
          <section key={group}>
            <h4>
              {t(`shot.group.${group}`)} <small>{shots.length}</small>
            </h4>
            <div className="library-grid">
              {shots.map((s) => {
                const filmed = all[s.id]
                return (
                  <button key={s.id} className="library-card" data-testid={`shot-${s.id}`} title={t(`shot.${s.id}.about`)} onClick={() => setShown(s)}>
                    <span className="library-picture" data-testid={filmed ? 'filmed' : undefined}>
                      {filmed ? (
                        <Flip pictures={filmed.pictures} rest />
                      ) : (
                        <img src={files[`../assets/shots/${s.id}.jpg`]} alt="" loading="lazy" decoding="async" />
                      )}
                    </span>
                    <b>{name(s.id)}</b>
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}

const hiding = (placed: PlacedShot, t: Translate): string => placed.behind.map((n) => (n === 'wall' ? t('shot.wall') : n)).join(' · ')

// A shot from its beginning to its end and again; with `rest`, its middle until the mouse is on it.
function Flip({ pictures, rest = false, testId }: { pictures: string[]; rest?: boolean; testId?: string }): JSX.Element {
  const [at, setAt] = useState(0)
  const [over, setOver] = useState(false)
  const playing = pictures.length > 1 && (over || !rest)
  useEffect(() => {
    if (!playing) return
    setAt(0)
    const next = setInterval(() => setAt((n) => (n + 1) % (pictures.length + 3)), 180)
    return () => clearInterval(next)
  }, [pictures, playing])
  // It holds the last picture for a moment before it begins again.
  return (
    <img
      data-testid={testId}
      src={pictures[playing ? Math.min(at, pictures.length - 1) : rest ? Math.floor(pictures.length / 2) : 0]}
      alt=""
      onMouseEnter={() => setOver(true)}
      onMouseLeave={() => setOver(false)}
    />
  )
}
