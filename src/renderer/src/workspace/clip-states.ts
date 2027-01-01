import type { ClipState } from '../../../shared/review.js'
import { fileOf } from '../../../shared/workspace/pictures.js'
import type { Generation } from '../../../shared/workspace/records.js'
import { sceneVersions, type Workspace } from '../app/workspace.js'
import { bridge } from '../bridge.js'
import { useFromFolder } from './MadeFiles.js'

// How a finished video stands; none when it passed or is no file of the project.
export type StateOf = (url: string | null | undefined) => ClipState['state'] | undefined

// The finished versions of a scene, newest first, and how any finished video of the project stands.
export function useVersions(ws: Workspace, sceneId: string | null): [Generation[], StateOf] {
  const clips = useFromFolder(ws.project.root, bridge.clipStates)
  const stateOf: StateOf = (url) => (url?.startsWith('forelens-file:') ? clips?.find((c) => c.file === fileOf(url).normalize())?.state : undefined)
  return [sceneId ? sceneVersions(ws, sceneId) : [], stateOf]
}
