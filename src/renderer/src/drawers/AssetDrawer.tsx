import { useRef, type JSX } from 'react'
import { X } from 'lucide-react'
import type { Asset } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import { nameOf, type Workspace, type WorkspaceAction } from '../app/workspace.js'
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
  const uploads = ws.assets.filter((a) => a.kind === 'upload')
  const made = ws.assets.filter((a) => a.kind !== 'upload' && a.owner !== null)
  const tile = (a: Asset): JSX.Element => {
    const Icon = FILE_ICON[a.url && (a.media === 'audio' || a.media === 'model') ? a.media : 'file']
    return (
      <button key={a.id} className={`tile${a.url ? '' : ' tile-needed'}${a.trial ? ' tile-trial' : ''}`} data-testid={`asset-${a.id}`} title={a.label} onClick={() => a.url && onOpen(a.id)}>
        <span className="tile-picture">{a.source === 'needed' ? t(`asset.step.${a.step}`) : !a.url || a.media === 'audio' || a.media === 'model' ? <Icon /> : a.media === 'video' ? <video src={a.url} muted /> : <img src={a.url} alt="" />}</span>
        <span className="tile-caption">{a.label}</span>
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
        {uploads.length > 0 && (
          <section>
            <h4>{t('assets.yours')}</h4>
            <div className="tiles">{uploads.map(tile)}</div>
          </section>
        )}
        {ws.assets.length === 0 && <p className="none">{t('assets.empty')}</p>}
        {made.length > 0 && (
          <section>
            <h4>{t('assets.crew')}</h4>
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
