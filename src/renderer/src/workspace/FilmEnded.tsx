import type { JSX } from 'react'
import type { Translate } from '../i18n.js'

// Over the picture when the last scene has played. A film that waits for the user is agreed to, or not, right there.
export function FilmEnded({ t, onAnswer, onRestart }: { t: Translate; onAnswer: ((change?: string) => void) | null; onRestart(): void }): JSX.Element {
  return (
    <div className="overlay" data-testid="film-ended">
      <p>{t('film.ended')}</p>
      {onAnswer && <p className="hint">{t('film.next')}</p>}
      <div className="overlay-actions">
        {onAnswer && (
          <>
            <button className="primary" data-testid="film-agree" onClick={() => onAnswer()}>
              {t('table.agree')}
            </button>
            <button data-testid="film-refuse" onClick={() => onAnswer('')}>
              {t('table.refuse')}
            </button>
          </>
        )}
        <button className={onAnswer ? '' : 'primary'} onClick={onRestart}>
          {t('timeline.restart')}
        </button>
      </div>
    </div>
  )
}
