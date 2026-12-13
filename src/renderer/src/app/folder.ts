import { fromSample } from '../../../shared/scene-file.js'
import { bridge } from '../bridge.js'
import { makeWorkspace, type Text, type Workspace } from './workspace.js'

// The last part of a path, which names the file or folder.
export const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path

// A project folder opened in the main process, shown with the director only: its records (agents, chat, tasks) are not
// stored in the folder yet and live in this window until #9 writes them (design 6.3, temporary until then).
export async function folderWorkspace(root: string, text: Text): Promise<Workspace> {
  const bundle = await bridge.getScene()
  const { file, prefabs } = fromSample(bundle)
  return makeWorkspace(
    {
      project: { id: root, title: fileName(root), source: 'folder', root, settings: { directGeneration: false, trialAllowanceUsd: 0 }, style: '', format: { fps: bundle.fps, width: bundle.width, height: bundle.height } },
      scenes: [{ id: file.id, title: text('scene.numbered', { n: 1 }), summary: '', music: '', setId: null, files: { scene: file, prefabs }, lightCues: [] }],
      agents: [{ id: 'director', name: text('template.director'), avatar: { kind: 'color', value: 'blue' }, template: 'director', description: text('templateDescription.director'), addedBy: 'default', skills: [] }],
      tasks: [],
      messages: [],
      queue: [],
      annotations: [],
      pages: [],
      assets: [],
      generations: [],
      outputs: {},
      script: { sections: [{ sceneId: file.id, blocks: [{ type: 'sceneHeading', text: text('scene.numbered', { n: 1 }) }] }] },
      notifications: [],
      spentUsd: { trial: 0, delivery: 0 },
    },
    text,
  )
}
