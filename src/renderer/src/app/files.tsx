import { useState, type JSX } from 'react'
import { Box, FileText, Film, Image, Music, Sparkles, X, type LucideIcon } from 'lucide-react'
import type { Attachment } from '../../../shared/workspace/records.js'
import { SYSTEM_FILES } from '../../../shared/system-files.js'
import { bridge } from '../bridge.js'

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
const nextId = (): string => `file-${Date.now().toString(36)}-${(counter++).toString(36)}`
// Where a file is on this computer; empty for a pasted picture, which has no file behind it.
const pathOf = (file: File): { path?: string } => {
  const path = bridge.pathForFile(file)
  return path ? { path } : {}
}

// Files the user dropped, pasted or picked, shown from blob: addresses until they are taken into the project.
export function attachmentsFrom(files: File[]): Attachment[] {
  return files.map((f) => {
    const kind = kindOf(f)
    return { id: nextId(), name: f.name, kind, url: kind === 'image' || kind === 'video' || kind === 'audio' ? URL.createObjectURL(f) : '', ...pathOf(f) }
  })
}

// The files with more after them; a name already taken gets a number, so naming a file means one file.
export function joinFiles(files: Attachment[], more: Attachment[]): Attachment[] {
  const all = [...files]
  for (const f of more) {
    let name = f.name
    for (let n = 2; all.some((x) => x.name === name); n++) name = f.name.replace(/(\.[^.]+)?$/, (extension) => ` ${n}${extension}`)
    all.push({ ...f, name })
  }
  return all
}

// What a folder holds; a folder that cannot be listed holds nothing for the drop.
const entriesOf = async (folder: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> => {
  const reader = folder.createReader()
  const all: FileSystemEntry[] = []
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve) => reader.readEntries(resolve, () => resolve([])))
    if (batch.length === 0) return all
    all.push(...batch)
  }
}
const fileOf = (entry: FileSystemFileEntry): Promise<File> => new Promise((resolve, reject) => entry.file(resolve, reject))

// The files that could be read; one that cannot (no permission, a broken link) is left out of the drop.
const readable = async (entries: FileSystemFileEntry[]): Promise<File[]> =>
  (await Promise.allSettled(entries.map(fileOf))).flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))

// What a drop brings: a folder holding SKILL.md is one skill; any other folder brings the files directly inside it,
// without the ones the system writes there.
export async function droppedFiles(transfer: DataTransfer): Promise<Attachment[]> {
  // The items can only be read during the drop event, so they are all taken before the first await.
  const items = [...transfer.items].filter((i) => i.kind === 'file').map((i) => ({ entry: i.webkitGetAsEntry(), file: i.getAsFile() }))
  const out: Attachment[] = []
  for (const { entry, file } of items) {
    if (entry?.isDirectory) {
      const children = await entriesOf(entry as FileSystemDirectoryEntry)
      if (children.some((c) => c.isFile && /^SKILL\.md$/i.test(c.name)))
        out.push({ id: nextId(), name: entry.name, kind: 'skill', url: '', ...(file ? pathOf(file) : {}) })
      else out.push(...attachmentsFrom(await readable(children.filter((c) => c.isFile && !SYSTEM_FILES.has(c.name)) as FileSystemFileEntry[])))
    } else if (file) out.push(...attachmentsFrom([file]))
  }
  return out
}

// The mark of a file that has no picture to show.
export const FILE_ICON: Record<Attachment['kind'], LucideIcon> = { image: Image, video: Film, audio: Music, model: Box, skill: Sparkles, file: FileText }

export function FileChip({ file, onRemove, onOpen }: { file: Attachment; onRemove?: () => void; onOpen?: () => void }): JSX.Element {
  const [broken, setBroken] = useState<string | null>(null)
  const shown = file.url !== '' && file.url !== broken
  const lost = (): void => setBroken(file.url)
  const Icon = FILE_ICON[file.kind]
  return (
    <span className={onOpen ? 'file-chip can-open' : 'file-chip'} title={file.name} onClick={onOpen}>
      <span className="file-thumb">
        {shown && file.kind === 'image' ? (
          <img src={file.url} alt="" onError={lost} />
        ) : shown && file.kind === 'video' ? (
          <video src={file.url} muted onError={lost} />
        ) : (
          <Icon />
        )}
      </span>
      <span className="file-name">{file.name}</span>
      {onRemove && (
        <button className="icon-button" onClick={onRemove}>
          <X />
        </button>
      )}
    </span>
  )
}
