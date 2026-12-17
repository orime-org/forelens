import { fromSample } from '../../../shared/scene-file.js'
import { z } from 'zod'
import { bridge } from '../bridge.js'
import { AgentSchema, AssetSchema, ScriptSchema, TaskSchema, WorkspaceSchema } from '../../../shared/workspace/records.js'

// What the window writes into .forelens/records.json; scenes are kept without their files, read from scenes/ instead.
const KeptRecordsSchema = z.object({ scenes: z.array(WorkspaceSchema.shape.scenes.element.omit({ files: true })), script: ScriptSchema, assets: z.array(AssetSchema), agents: z.array(AgentSchema).min(1), tasks: z.array(TaskSchema) })
import { makeWorkspace, newDirector, type Text, type Workspace } from './workspace.js'

// The last part of a path, which names the file or folder.
export const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path

// A project folder opened in the main process, shown with the director only: its records (agents, chat, tasks) are not
// stored in the folder yet and live in this window until #9 writes them (design 6.3, temporary until then).
// `fresh`: a project just started from the home page, which lists no scenes until the director breaks the story down.
export async function folderWorkspace(root: string, text: Text, fresh = false): Promise<Workspace> {
  const bundle = await bridge.getScene()
  const worker = await bridge.getProjectWorker(root)
  const kept = KeptRecordsSchema.safeParse(await bridge.loadRecords(root))
  const records = kept.success ? kept.data : null
  const { file, prefabs } = fromSample(bundle)
  return makeWorkspace(
    {
      project: { id: root, title: fileName(root), source: 'folder', root, ...(worker ? { worker } : {}), settings: { directGeneration: false, trialAllowanceUsd: 0 }, style: '', format: { fps: bundle.fps, width: bundle.width, height: bundle.height, world: bundle.world } },
      scenes: records ? records.scenes.map((x) => ({ ...x, files: null })) : fresh ? [] : [{ id: file.id, title: text('scene.numbered', { n: 1 }), summary: '', music: '', set: null, files: { scene: file, prefabs }, lightCues: [] }],
      agents: records ? records.agents : [newDirector(text)],
      tasks: records ? records.tasks : [],
      messages: fresh ? [] : await bridge.loadChat(root),
      queue: [],
      annotations: [],
      pages: [],
      assets: records ? records.assets : [],
      generations: [],
      outputs: {},
      script: records ? records.script : { sections: fresh ? [] : [{ sceneId: file.id, blocks: [{ type: 'sceneHeading', text: text('scene.numbered', { n: 1 }) }] }] },
      notifications: [],
      spentUsd: { trial: 0, delivery: 0 },
    },
    text,
  )
}
