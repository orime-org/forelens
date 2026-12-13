import type { JSX } from 'react'
import type { Attachment } from '../../../shared/workspace/records.js'

const SKILL = /(^SKILL\.md$|\.skill$|\.zip$)/i
const MODEL = /\.(glb|gltf|fbx|obj|usdz?)$/i

export function kindOf(file: File): Attachment['kind'] {
  if (SKILL.test(file.name)) return 'skill'
  if (MODEL.test(file.name)) return 'model'
  if (file.type.startsWith('image/')) return 'image'
  if (file.type.startsWith('video/')) return 'video'
  if (file.type.startsWith('audio/')) return 'audio'
  return 'file'
}

let counter = 0
// Files the user dropped, pasted or picked, shown from blob: addresses until they are taken into the project.
export function attachmentsFrom(files: File[]): Attachment[] {
  return files.map((f) => {
    const kind = kindOf(f)
    return { id: `file-${Date.now().toString(36)}-${(counter++).toString(36)}`, name: f.name, kind, url: kind === 'image' || kind === 'video' || kind === 'audio' ? URL.createObjectURL(f) : '' }
  })
}

const SYMBOL: Partial<Record<Attachment['kind'], string>> = { audio: '♪', model: '◈', skill: '⚙', file: '▤' }

export function FileChip({ file, onRemove }: { file: Attachment; onRemove?: () => void }): JSX.Element {
  return (
    <span className="file-chip" title={file.name}>
      <span className="file-thumb">{file.kind === 'image' ? <img src={file.url} alt="" /> : file.kind === 'video' ? <video src={file.url} muted /> : SYMBOL[file.kind]}</span>
      <span className="file-name">{file.name}</span>
      {onRemove && (
        <button onClick={onRemove} aria-label="remove">
          ×
        </button>
      )}
    </span>
  )
}
