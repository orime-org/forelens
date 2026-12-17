import { fromSample } from '../../../shared/scene-file.js'
import { bridge } from '../bridge.js'
import { makeWorkspace, newDirector, type Text, type Workspace } from './workspace.js'

// The last part of a path, which names the file or folder.
export const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path

// A project folder opened in the main process, shown with the director only: its records (agents, chat, tasks) are not
// stored in the folder yet and live in this window until #9 writes them (design 6.3, temporary until then).
// `fresh`: a project just started from the home page, which lists no scenes until the director breaks the story down.
export async function folderWorkspace(root: string, text: Text, fresh = false): Promise<Workspace> {
  const bundle = await bridge.getScene()
  const worker = await bridge.getProjectWorker(root)
  const { file, prefabs } = fromSample(bundle)
  return makeWorkspace(
    {
      project: { id: root, title: fileName(root), source: 'folder', root, ...(worker ? { worker } : {}), settings: { directGeneration: false, trialAllowanceUsd: 0 }, style: '', format: { fps: bundle.fps, width: bundle.width, height: bundle.height, world: bundle.world } },
      scenes: fresh ? [] : [{ id: file.id, title: text('scene.numbered', { n: 1 }), summary: '', music: '', set: null, files: { scene: file, prefabs }, lightCues: [] }],
      agents: [newDirector(text)],
      tasks: [],
      messages: fresh ? [] : await bridge.loadChat(root),
      queue: [],
      annotations: [],
      pages: [],
      assets: [],
      generations: [],
      outputs: {},
      script: { sections: fresh ? [] : [{ sceneId: file.id, blocks: [{ type: 'sceneHeading', text: text('scene.numbered', { n: 1 }) }] }] },
      notifications: [],
      spentUsd: { trial: 0, delivery: 0 },
    },
    text,
  )
}
