import { useEffect, useRef, useState, type JSX } from 'react'
import type { Asset, Attachment } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import type { Workspace, WorkspaceAction } from '../app/workspace.js'
import { attachmentsFrom } from '../app/files.js'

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
  // Files dropped or picked here are shown at once; the asset agent takes them in once uploads are wired up (#9).
  const [uploads, setUploads] = useState<Attachment[]>([])
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const add = (e: Event): void => setUploads((u) => [...u, ...(e as CustomEvent<Attachment[]>).detail])
    window.addEventListener('forelens:asset-files', add)
    return () => window.removeEventListener('forelens:asset-files', add)
  }, [])
  const ownerName = (owner: string): string => ws.scenes.flatMap((s) => (s.files ? Object.entries(s.files.scene.entities) : [])).find(([id]) => id === owner)?.[1].name ?? ws.agents.find((a) => a.boundEntityId === owner || a.id === owner)?.name ?? owner
  const groups = [...new Set(ws.assets.filter((a) => a.source !== 'user' || a.kind !== 'upload').map((a) => a.owner))]
  const tile = (a: Asset): JSX.Element => (
    <button key={a.id} className={`tile${a.url ? '' : ' tile-needed'}${a.trial ? ' tile-trial' : ''}`} data-testid={`asset-${a.id}`} onClick={() => a.url && onOpen(a.id)}>
      <span className="tile-picture">{a.url ? a.media === 'audio' ? '♪' : <img src={a.url} alt="" /> : t(`asset.step.${a.step}`)}</span>
      <span className="tile-caption">{a.label}</span>
      {a.source === 'generated' && <span className="hint">{t('asset.generated')}</span>}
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
  return (
    <aside className="drawer" data-testid="asset-drawer">
      <div className="drawer-head">
        <h3>{t('assets.title')}</h3>
        <button onClick={onClose}>{t('dialog.close')}</button>
      </div>
      <div className={`drop-zone${dropping ? ' dropping' : ''}`} data-drop="assets">
        {t('assets.drop')}
        <button onClick={() => picker.current?.click()}>{t('assets.pick')}</button>
        <input ref={picker} type="file" multiple hidden onChange={(e) => setUploads([...uploads, ...attachmentsFrom([...(e.target.files ?? [])])])} />
      </div>
      {(uploads.length > 0 || ws.assets.some((a) => a.kind === 'upload')) && (
        <section>
          <h4>{t('assets.yours')}</h4>
          <div className="tiles">
            {uploads.map((u) => (
              <span key={u.id} className="tile tile-new">
                <span className="tile-picture">{u.kind === 'image' ? <img src={u.url} alt="" /> : '▤'}</span>
                <span className="tile-caption">{u.name}</span>
              </span>
            ))}
            {ws.assets.filter((a) => a.kind === 'upload').map(tile)}
          </div>
        </section>
      )}
      {ws.assets.length === 0 && uploads.length === 0 && <p className="none">{t('assets.empty')}</p>}
      {groups.map((owner) => (
        <section key={owner}>
          <h4>{ownerName(owner)}</h4>
          <div className="tiles">{ws.assets.filter((a) => a.owner === owner && a.kind !== 'upload').map(tile)}</div>
        </section>
      ))}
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
    </aside>
  )
}
