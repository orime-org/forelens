import { useCallback, useEffect, useState, type JSX } from 'react'
import type { Software } from '../../../shared/settings.js'
import { bridge } from '../bridge.js'
import type { Translate } from '../i18n.js'

interface Props {
  t: Translate
  kind: 'software' | 'files'
  title: string
  hint: string
  read(): Promise<Software[]>
  askAgain(id: string): Promise<void>
}

// What the crew uses without asking, each with a way back. Nothing is shown while there is none.
function AllowedSection({ t, kind, title, hint, read, askAgain }: Props): JSX.Element | null {
  const [allowed, setAllowed] = useState<Software[]>([])
  const load = useCallback((): Promise<void> => read().then(setAllowed), [read])
  useEffect(() => void load(), [load])
  if (allowed.length === 0) return null
  return (
    <section className="field" data-testid={kind}>
      <h3>{title}</h3>
      <span className="hint">{hint}</span>
      {allowed.map(({ id, name }) => (
        <div key={id} className="row-actions spread">
          <strong {...(kind === 'files' ? { className: 'path', title: name } : {})}>{name}</strong>
          <button data-testid={`${kind}-ask-again`} onClick={() => void askAgain(id).then(load)}>
            {t('outside.askAgain')}
          </button>
        </div>
      ))}
    </section>
  )
}

const files = (): Promise<Software[]> => bridge.allowedFiles().then((paths) => paths.map((path) => ({ id: path, name: path })))

export const SoftwareSection = ({ t }: { t: Translate }): JSX.Element => (
  <AllowedSection
    t={t}
    kind="software"
    title={t('computer.title')}
    hint={t('computer.hint')}
    read={bridge.allowedSoftware}
    askAgain={bridge.askAgainForSoftware}
  />
)
export const FilesSection = ({ t }: { t: Translate }): JSX.Element => (
  <AllowedSection t={t} kind="files" title={t('files.title')} hint={t('files.hint')} read={files} askAgain={bridge.askAgainForFiles} />
)
