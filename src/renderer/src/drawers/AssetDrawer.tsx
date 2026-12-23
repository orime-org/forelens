import { useRef, type JSX } from 'react'
import { X } from 'lucide-react'
import type { Asset } from '../../../shared/workspace/records.js'
import { isCharacter, isPlace } from '../../../shared/workspace/pictures.js'
import type { Translate } from '../i18n.js'
import { nameOf, pictured, type Workspace, type WorkspaceAction } from '../app/workspace.js'
import { attachmentsFrom, FILE_ICON } from '../app/files.js'

const PREFABS = ['people', 'actions', 'furniture', 'buildings', 'other'] as const

interface Props {
  ws: Workspace
  dispatch(action: WorkspaceAction): void
  t: Translate
  dropping: boolean
  onClose(): void
  onOpen(assetId: string): void
}

export function AssetDrawer({ ws, dispatch, t, dropping, onClose, onOpen }: Props): JSX.Element {
  const picker = useRef<HTMLInputElement>(null)
  const loose = ws.assets.filter((a) => pictured(ws, a) === null)
  const uploads = loose.filter((a) => a.kind === 'upload')
  // The newest first.
  const made = loose.filter((a) => a.kind !== 'upload').reverse()
  // Everyone and everything the film has, each with its pictures.
  const names = [...new Set(ws.assets.flatMap((a) => pictured(ws, a) ?? []))]
  const shown = { characters: names.filter((n) => isCharacter(ws, n)), places: names.filter((n) => !isCharacter(ws, n) && isPlace(ws, n)), things: names.filter((n) => !isCharacter(ws, n) && !isPlace(ws, n)) }
  const tile = (a: Asset): JSX.Element => {
    const Icon = FILE_ICON[a.url && (a.media === 'audio' || a.media === 'model') ? a.media : 'file']
    return (
      <button key={a.id} className={`tile${a.url ? '' : ' tile-needed'}${a.trial ? ' tile-trial' : ''}`} data-testid={`asset-${a.id}`} title={a.label} onClick={() => a.url && onOpen(a.id)}>
        <span className="tile-picture">{a.source === 'needed' ? t(a.step === 'awaiting_confirm' ? 'asset.noPicture' : `asset.step.${a.step}`) : !a.url || a.media === 'audio' || a.media === 'model' ? <Icon /> : a.media === 'video' ? <video src={a.url} muted /> : <img src={a.url} alt="" />}</span>
        <span className="tile-caption">{a.name ?? a.label}</span>
        {a.name && a.url && a.media === 'image' && <span className={`chip ${a.step === 'ready' ? 'chip-ok' : 'chip-warn'}`}>{t(a.step === 'ready' ? 'asset.used' : 'asset.toSee')}</span>}
        {a.kind !== 'upload' && a.owner && <span className="hint">{[nameOf(ws, a.owner), a.source === 'generated' && t('asset.generated')].filter(Boolean).join(' · ')}</span>}
        {a.kind === 'upload' && (a.owner || a.usage) && <span className="hint">{[a.owner && nameOf(ws, a.owner), a.usage && t(`asset.usage.${a.usage}`)].filter(Boolean).join(' · ')}</span>}
        {a.trial && (
          <span className="tile-trial-row">
            <span className="chip chip-warn">{t('asset.trial')}</span>
            <button
              data-testid={`keep-${a.id}`}
              onClick={(e) => {
                e.stopPropagation()
                dispatch({ type: 'keepTrial', assetId: a.id })
              }}
            >
              {t('asset.keepTrial')}
            </button>
          </span>
        )}
      </button>
    )
  }
  return (
    <aside className="drawer" data-testid="asset-drawer">
      <div className="drawer-head">
        <h3>{t('assets.title')}</h3>
        <button className="icon-button" title={t('dialog.close')} onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="drawer-body">
        <div className={`drop-zone${dropping ? ' dropping' : ''}`} data-drop="assets">
          {t('assets.drop')}
          <button onClick={() => picker.current?.click()}>{t('assets.pick')}</button>
          <input ref={picker} type="file" multiple hidden onChange={(e) => dispatch({ type: 'addUploads', files: attachmentsFrom([...(e.target.files ?? [])]) })} />
        </div>
        {(['characters', 'places', 'things'] as const).map(
          (kind) =>
            shown[kind].length > 0 && (
              <section key={kind} data-testid={`assets-${kind}`}>
                <h4>{t(`assets.${kind}`)}</h4>
                <div className="tiles">{shown[kind].flatMap((n) => ws.assets.filter((a) => pictured(ws, a) === n)).map(tile)}</div>
              </section>
            ),
        )}
        {uploads.length > 0 && (
          <section>
            <h4>{t('assets.yours')}</h4>
            <div className="tiles">{uploads.map(tile)}</div>
          </section>
        )}
        {ws.assets.length === 0 && <p className="none">{t('assets.empty')}</p>}
        {made.length > 0 && (
          <section>
            <h4>{t('assets.made')}</h4>
            <div className="tiles">{made.map(tile)}</div>
          </section>
        )}
        <section>
          <h4>{t('assets.prefabs')}</h4>
          <table>
            <tbody>
              {PREFABS.map((p) => (
                <tr key={p}>
                  <th>{t(`assets.prefab.${p}`)}</th>
                  <td>{t(`assets.prefab.${p}.items`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </aside>
  )
}
