// A picture, video, sound or 3D model an agent made in the project folder.
export interface MadeFile {
  // Its path in the project folder, with forward slashes.
  path: string
  url: string
  // When it was written, in milliseconds.
  at: number
  // The agent that made it, when that is on record.
  by?: string
  // The files of the project it was generated from.
  from?: string[]
}

export type MadeKind = 'white' | 'depth' | 'real' | 'code' | 'set' | 'image' | 'video' | 'audio' | 'model' | 'page'

export const mediaOf = (path: string): 'image' | 'video' | 'audio' | 'model' | null =>
  /\.(png|jpe?g|webp)$/i.test(path)
    ? 'image'
    : /\.(mp4|webm|mov)$/i.test(path)
      ? 'video'
      : /\.(mp3|wav|m4a)$/i.test(path)
        ? 'audio'
        : /\.(glb|gltf)$/i.test(path)
          ? 'model'
          : null

// A file ForeLens opens in its own window, by its path in the project folder: with the line a link names and, for a
// text, its words.
export interface LinkedFile {
  path: string
  line?: number
  text?: string
  // What it is shown as, where its name says nothing to the user.
  title?: string
}
// One of ForeLens's own records of the project, which a place in the window shows: what was spent (at one record, by its
// id), what the agents made, an agent's chat.
export type OwnRecord = { record: 'spending'; id?: string } | { record: 'made' } | { record: 'chat'; agentId: string }
// A web page is one an agent wrote for the user to read, in the style ForeLens gives them all: not one the user gave, and
// not one that draws a shot.
export const viewedAs = (path: string): 'image' | 'video' | 'audio' | 'page' | 'text' | null =>
  /\.html?$/i.test(path)
    ? /^(assets\/originals|shots)\//.test(path)
      ? null
      : 'page'
    : /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(path)
      ? 'image'
      : /\.(mp4|webm|mov|m4v)$/i.test(path)
        ? 'video'
        : /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(path)
          ? 'audio'
          : /\.(md|markdown|txt|log|jsonl?|csv|tsv|srt|vtt|ass|fountain|ya?ml|toml|xml|edl|py|sh|[cm]?[jt]s|css|glsl)$/i.test(path)
            ? 'text'
            : null

// A file name as a title: without the extension, and for a generated file without the task it came from
// ("-Title-in-words-0d164292-4.png").
export const titleOf = (path: string): string => {
  const stem = path.slice(path.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '')
  return stem.replace(/-[0-9a-f]{8}(-\d+)?$/, '').replace(/^-+|-+$/g, '') || stem
}

// What a file is, by where ForeLens's own tools write it: renders/<scene>/<camera or cut>-white.mp4 and so on. `title`
// is what the file itself is called, and is left out where the kind says it all.
export function madeOf(path: string): { kind: MadeKind; title?: string; scene?: string } {
  const media = mediaOf(path) ?? (viewedAs(path) === 'page' ? 'page' : 'image')
  const [, scene, name] = /^renders\/([^/]+)\/(?:.*\/)?([^/]+)\.[^.]+$/.exec(path) ?? []
  if (!scene || !name) return { kind: media, title: titleOf(path) }
  const recorded = media === 'video' && /^(.+?)-(white|depth)(?:-(\d+-\d+))?(?:-[0-9a-f]{8})?$/.exec(name)
  if (recorded) {
    const title = [recorded[1] === 'cut' ? '' : recorded[1], recorded[3]].filter(Boolean).join(' ')
    return { kind: recorded[2] as 'white' | 'depth', scene, ...(title ? { title } : {}) }
  }
  if (media === 'video' && /^real-\d+$/.test(name)) return { kind: 'real', scene }
  if (media === 'image' && /^set-\d(-[0-9a-f]{8})?$/.test(name)) return { kind: 'set', scene }
  const code = /^(.+)-code(-\d)?$/.exec(name)
  if (code) return { kind: 'code', scene, title: code[1]! }
  return { kind: media, scene, title: titleOf(path) }
}

// Whether a file is a still an agent took of its scenes and clips to check its own work, thousands of them in a film.
// A picture for the user is generated, a set or a shot drawn by code, or put into the library.
export const isCheck = (path: string): boolean => path.startsWith('renders/') && mediaOf(path) === 'image' && !['set', 'code'].includes(madeOf(path).kind)
