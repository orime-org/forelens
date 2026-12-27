import { useState, type JSX } from 'react'
import { ChevronLeft } from 'lucide-react'
import { FILM_STYLES, STYLE_GROUPS, type FilmStyle } from '../../../shared/film-styles.js'
import type { Translate } from '../i18n.js'
import { useKeptPlace } from './kept-place.js'

const files = import.meta.glob<string>('../assets/styles/*.jpg', { eager: true, query: '?url', import: 'default' })
export const stylePicture = (id: string): string | undefined => files[`../assets/styles/${id}.jpg`]
export const styleName = (t: Translate, id: string): string => t(`style.${id}`)

// The built-in styles, each shown by the same moment drawn in it. Picking one shows it large, with the two things the
// user can ask for; what they ask goes out in their own words, so the director works from it as from any other wish.
export function StyleGallery({ t, onAsk }: { t: Translate; onAsk(text: string, use: string | null): void }): JSX.Element {
  const [shown, setShown] = useState<FilmStyle | null>(null)
  const page = useKeptPlace(shown ? null : 'all')
  if (shown) {
    const name = styleName(t, shown.id)
    return (
      <div ref={page} className="style-shown" data-testid="style-shown">
        <button data-testid="style-back" onClick={() => setShown(null)}>
          <ChevronLeft />
          {t('style.back')}
        </button>
        <img src={stylePicture(shown.id)} alt="" />
        <h4>{name}</h4>
        <p>{t(`style.${shown.id}.about`)}</p>
        <div className="row-actions">
          <button className="primary" data-testid="style-use" onClick={() => onAsk(t('style.use.ask', { name }), name)}>
            {t('style.use')}
          </button>
          <button data-testid="style-try" onClick={() => onAsk(t('style.try.ask', { name }), null)}>
            {t('style.try')}
          </button>
        </div>
      </div>
    )
  }
  return (
    <div ref={page} data-testid="style-gallery">
      {STYLE_GROUPS.map((group) => {
        const all = FILM_STYLES.filter((s) => s.group === group)
        return (
          <section key={group}>
            <h4>
              {t(`style.group.${group}`)} <small>{all.length}</small>
            </h4>
            <div className="library-grid">
              {all.map((s) => (
                <button key={s.id} className="library-card" data-testid={`style-${s.id}`} title={t(`style.${s.id}.about`)} onClick={() => setShown(s)}>
                  <span className="library-picture">
                    <img src={stylePicture(s.id)} alt="" loading="lazy" decoding="async" />
                  </span>
                  <b>{styleName(t, s.id)}</b>
                </button>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
