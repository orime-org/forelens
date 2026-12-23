import { fromSample } from '../../../shared/scene-file.js'
import { z } from 'zod'
import { bridge } from '../bridge.js'
import { AgentSchema, AnnotationSchema, AssetSchema, GenerationSchema, PageSchema, ScriptSchema, TaskSchema, WorkspaceSchema } from '../../../shared/workspace/records.js'

// What the window writes into .forelens/records.json; scenes are kept without their files, read from scenes/ instead.
// Agents of a kind no longer offered (records kept before the crew was settled on four kinds) are left out.
const KeptAgentsSchema = z.preprocess((value) => (Array.isArray(value) ? value.filter((a) => AgentSchema.safeParse(a).success) : value), z.array(AgentSchema))
const KeptRecordsSchema = z.object({ look: z.object({ style: z.string(), music: z.string() }).optional(), scenes: z.array(WorkspaceSchema.shape.scenes.element.omit({ files: true })), script: ScriptSchema, assets: z.array(AssetSchema), agents: KeptAgentsSchema, tasks: z.array(TaskSchema), generations: z.array(GenerationSchema).default([]), annotations: z.array(AnnotationSchema).default([]), pages: z.array(PageSchema).default([]) })
import { makeWorkspace, startingCrew, type Text, type Workspace } from './workspace.js'

// The last part of a path, which names the file or folder.
export const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path

// A project folder opened in the main process, with its kept records (agents, tasks, notes, script) when it has them.
// `fresh`: a project just started from the home page, which lists no scenes until the director breaks the story down.
export async function folderWorkspace(root: string, text: Text, fresh = false): Promise<Workspace> {
  const bundle = await bridge.getScene()
  const worker = await bridge.getProjectWorker(root)
  const kept = KeptRecordsSchema.safeParse(await bridge.loadRecords(root))
  const records = kept.success ? kept.data : null
  const { file, prefabs } = fromSample(bundle)
  return makeWorkspace(
    {
      project: { id: root, title: fileName(root), source: 'folder', root, ...(worker ? { worker } : {}), settings: { directGeneration: false, trialAllowanceUsd: 0 }, style: records?.look?.style ?? '', music: records?.look?.music ?? '', format: { fps: bundle.fps, width: bundle.width, height: bundle.height, world: bundle.world } },
      scenes: records ? records.scenes.map((x) => ({ ...x, files: null })) : fresh ? [] : [{ id: file.id, title: text('scene.numbered', { n: 1 }), summary: '', music: '', light: '', set: null, files: { scene: file, prefabs }, lightCues: [] }],
      agents: records ? [...startingCrew(text).filter((d) => !records.agents.some((a) => a.template === d.template)), ...records.agents] : startingCrew(text),
      // A run lives only as long as the window that started it, so a task kept as still running was cut off when
      // ForeLens closed; it ends as failed, and its agent takes new messages again.
      tasks: records ? records.tasks.map((k) => (k.status === 'in_progress' ? { ...k, status: 'failed' as const, result: text('task.interrupted') } : k)) : [],
      messages: fresh ? [] : await bridge.loadChat(root),
      queue: [],
      annotations: records ? records.annotations : [],
      pages: records ? records.pages : [],
      assets: records ? records.assets : [],
      generations: records ? records.generations : [],
      outputs: {},
      script: records ? records.script : { sections: fresh ? [] : [{ sceneId: file.id, blocks: [{ type: 'sceneHeading', text: text('scene.numbered', { n: 1 }) }] }] },
      notifications: [],
      spentUsd: { trial: 0, delivery: 0 },
    },
    text,
  )
}
