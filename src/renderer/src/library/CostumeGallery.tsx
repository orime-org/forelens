import { useState, type JSX } from 'react'
import { ChevronLeft } from 'lucide-react'
import { COSTUME_GROUPS, COSTUMES, type Costume } from '../../../shared/costumes.js'
import type { Translate } from '../i18n.js'
import { useKeptPlace } from './kept-place.js'

const small = import.meta.glob<string>('../assets/costumes/small/*.webp', { eager: true, query: '?url', import: 'default' })
const sheets = import.meta.glob<string>('../assets/costumes/sheet/*.webp', { eager: true, query: '?url', import: 'default' })
const sheetOf = (id: string): string | undefined => sheets[`../assets/costumes/sheet/${id}.webp`]

// A costume from all its sides, as a JPEG for an agent to put into the project.
export async function costumePicture(id: string): Promise<Uint8Array> {
  const url = sheetOf(id)
  if (!url) throw new Error(`there is no costume ${id}`)
  const image = await createImageBitmap(await (await fetch(url)).blob())
  const canvas = new OffscreenCanvas(image.width, image.height)
  canvas.getContext('2d')!.drawImage(image, 0, 0)
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer())
}

// The costumes by name. What the user picks, and for whom, goes to the director in their own words.
export function CostumeGallery({ t, people, onAsk }: { t: Translate; people: string[]; onAsk(text: string): void }): JSX.Element {
  const [shown, setShown] = useState<Costume | null>(null)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [sex, setSex] = useState('')
  const [who, setWho] = useState('')
  const page = useKeptPlace(shown ? null : 'all')
  const name = (c: Costume): string => t(`costume.${c.id}`)
  const kind = (c: Costume): string => t(`costume.kind.${c.kind}`)

  if (shown) {
    const values = { name: name(shown), who }
    return (
      <div ref={page} className="style-shown costume-shown" data-testid="costume-shown">
        <button data-testid="costume-back" onClick={() => setShown(null)}>
          <ChevronLeft />
          {t('costume.back')}
        </button>
        <h4>
          {values.name} <small>{kind(shown)}</small>
        </h4>
        {people.length > 0 && <div className="shot-choices">
          <label>
            {t('costume.for')}
            <select data-testid="costume-who" value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">{t('costume.forAny')}</option>
              {people.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        </div>}
        <button className="primary" data-testid="costume-use" onClick={() => onAsk(t(who ? 'costume.use.ask' : 'costume.use.askAny', values))}>
          {t('costume.use')}
        </button>
        <img src={sheetOf(shown.id)} alt="" />
      </div>
    )
  }

  const words = query.trim().toLowerCase()
  const found = COSTUMES.filter((c) => (group === '' || c.group === group) && (sex === '' || c.who === sex || c.who === 'anyone') && `${name(c)} ${kind(c)}`.toLowerCase().includes(words))
  return (
    <div ref={page} className="library-costumes" data-testid="costume-gallery">
      <div className="shot-choices">
        <input type="search" data-testid="costume-search" placeholder={t('costume.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
        <select data-testid="costume-group" value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">{t('costume.anyGroup')}</option>
          {COSTUME_GROUPS.map((g) => (
            <option key={g} value={g}>
              {t(`costume.group.${g}`)}
            </option>
          ))}
        </select>
        <select data-testid="costume-sex" value={sex} onChange={(e) => setSex(e.target.value)}>
          <option value="">{t('costume.anyWho')}</option>
          <option value="woman">{t('costume.woman')}</option>
          <option value="man">{t('costume.man')}</option>
        </select>
      </div>
      {found.length === 0 && <p className="none">{t('assets.notFound')}</p>}
      {COSTUME_GROUPS.map((g) => {
        const all = found.filter((c) => c.group === g)
        return (
          all.length > 0 && (
            <section key={g}>
              <h4>
                {t(`costume.group.${g}`)} <small>{all.length}</small>
              </h4>
              <div className="library-grid">
                {all.map((c) => (
                  <button key={c.id} className="library-card" data-testid={`costume-${c.id}`} title={name(c)} onClick={() => setShown(c)}>
                    <span className="library-picture">
                      <img src={small[`../assets/costumes/small/${c.id}.webp`]} alt="" loading="lazy" decoding="async" />
                    </span>
                    <b>{name(c)}</b>
                    <small>{kind(c)}</small>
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
