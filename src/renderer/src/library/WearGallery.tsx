import { useState, type JSX } from 'react'
import { ChevronLeft } from 'lucide-react'
import { WEAR, type Wear, type WearShelf } from '../../../shared/wear.js'
import type { Translate } from '../i18n.js'
import { useKeptPlace } from './kept-place.js'

const files = {
  ...import.meta.glob<string>('../assets/costumes/*/*.webp', { eager: true, query: '?url', import: 'default' }),
  ...import.meta.glob<string>('../assets/hairstyles/*.jpg', { eager: true, query: '?url', import: 'default' }),
}
const sheetOf = (shelf: WearShelf, id: string): string | undefined =>
  files[shelf === 'costume' ? `../assets/costumes/sheet/${id}.webp` : `../assets/hairstyles/${id}.jpg`]
const cardOf = (shelf: WearShelf, id: string): string | undefined => files[`../assets/costumes/small/${id}.webp`] ?? sheetOf(shelf, id)

// A costume or hairstyle from all its sides, as a JPEG for an agent to put into the project.
export async function wearPicture(shelf: WearShelf, id: string): Promise<Uint8Array> {
  const url = sheetOf(shelf, id)
  if (!url) throw new Error(`there is no picture of ${id}`)
  const image = await createImageBitmap(await (await fetch(url)).blob())
  const canvas = new OffscreenCanvas(image.width, image.height)
  canvas.getContext('2d')!.drawImage(image, 0, 0)
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer())
}

// The costumes, or the hairstyles, by name. What the user picks, and for whom, goes to the director in their own words.
export function WearGallery({ t, shelf, people, onAsk }: { t: Translate; shelf: WearShelf; people: string[]; onAsk(text: string): void }): JSX.Element {
  const [shown, setShown] = useState<Wear | null>(null)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [sex, setSex] = useState('')
  const [who, setWho] = useState('')
  const page = useKeptPlace(shown ? null : 'all')
  const name = (c: Wear): string => t(`${shelf}.${c.id}`)
  const kind = (c: Wear): string => (c.kind ? t(`${shelf}.kind.${c.kind}`) : '')

  if (shown) {
    const values = { name: name(shown), who }
    return (
      <div ref={page} className={`style-shown ${shelf}-shown`} data-testid={`${shelf}-shown`}>
        <button data-testid={`${shelf}-back`} onClick={() => setShown(null)}>
          <ChevronLeft />
          {t(`${shelf}.back`)}
        </button>
        <h4>
          {values.name} <small>{kind(shown)}</small>
        </h4>
        {people.length > 0 && (
          <div className="shot-choices">
            <label>
              {t(`${shelf}.for`)}
              <select data-testid={`${shelf}-who`} value={who} onChange={(e) => setWho(e.target.value)}>
                <option value="">{t(`${shelf}.forAny`)}</option>
                {people.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
          </div>
        )}
        <button className="primary" data-testid={`${shelf}-use`} onClick={() => onAsk(t(`${shelf}.use.${who ? 'ask' : 'askAny'}`, values))}>
          {t(`${shelf}.use`)}
        </button>
        <img src={sheetOf(shelf, shown.id)} alt="" />
      </div>
    )
  }

  const { groups, all: library } = WEAR[shelf]
  const words = query.trim().toLowerCase()
  const found = library.filter(
    (c) => (group === '' || c.group === group) && (sex === '' || c.who === sex || c.who === 'anyone') && `${name(c)} ${kind(c)}`.toLowerCase().includes(words),
  )
  return (
    <div ref={page} className={`library-${shelf}`} data-testid={`${shelf}-gallery`}>
      <div className="shot-choices">
        <input type="search" data-testid={`${shelf}-search`} placeholder={t(`${shelf}.search`)} value={query} onChange={(e) => setQuery(e.target.value)} />
        <select data-testid={`${shelf}-group`} value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">{t(`${shelf}.anyGroup`)}</option>
          {groups.map((g) => (
            <option key={g} value={g}>
              {t(`${shelf}.group.${g}`)}
            </option>
          ))}
        </select>
        <select data-testid={`${shelf}-sex`} value={sex} onChange={(e) => setSex(e.target.value)}>
          <option value="">{t(`${shelf}.anyWho`)}</option>
          <option value="woman">{t(`${shelf}.woman`)}</option>
          <option value="man">{t(`${shelf}.man`)}</option>
        </select>
      </div>
      {found.length === 0 && <p className="none">{t('assets.notFound')}</p>}
      {groups.map((g) => {
        const all = found.filter((c) => c.group === g)
        return (
          all.length > 0 && (
            <section key={g}>
              <h4>
                {t(`${shelf}.group.${g}`)} <small>{all.length}</small>
              </h4>
              <div className="library-grid">
                {all.map((c) => (
                  <button key={c.id} className="library-card" data-testid={`${shelf}-${c.id}`} title={name(c)} onClick={() => setShown(c)}>
                    <span className="library-picture">
                      <img src={cardOf(shelf, c.id)} alt="" loading="lazy" decoding="async" />
                    </span>
                    <b>{name(c)}</b>
                    {c.kind && <small>{kind(c)}</small>}
                  </button>
                ))}
              </div>
            </section>
          )
        )
      })}
    </div>
  )
}
