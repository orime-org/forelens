import { fromSample } from '../../../shared/scene-file.js'
import { z } from 'zod'
import { bridge } from '../bridge.js'
import {
  AgentSchema,
  AnnotationSchema,
  AssetSchema,
  GenerationSchema,
  KeptLookSchema,
  PageSchema,
  ScriptSchema,
  StepSchema,
  TaskSchema,
  WorkspaceSchema,
} from '../../../shared/workspace/records.js'

// What the window writes into .forelens/records.json; scenes are kept without their files, read from scenes/ instead.
// Agents of a kind no longer offered (records kept before the crew was settled on four kinds) are left out.
const KeptAgentsSchema = z.preprocess((value) => (Array.isArray(value) ? value.filter((a) => AgentSchema.safeParse(a).success) : value), z.array(AgentSchema))
const KeptRecordsSchema = KeptLookSchema.extend({
  scenes: z.array(WorkspaceSchema.shape.scenes.element.omit({ files: true })),
  script: ScriptSchema,
  assets: z.array(AssetSchema),
  agents: KeptAgentsSchema,
  withoutActor: z.array(z.string()).optional(),
  tasks: z.array(TaskSchema),
  steps: z.array(StepSchema).default([]),
  generations: z.array(GenerationSchema).default([]),
  annotations: z.array(AnnotationSchema).default([]),
  pages: z.array(PageSchema).default([]),
})
import { titleOf } from '../../../shared/made-files.js'
import { makeWorkspace, type Text, type Workspace } from './workspace.js'
import { startingCrew } from './crew.js'
import { workspaceReducer } from './workspace-reducer.js'

// The last part of a path, which names the file or folder.
export const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path

// A project folder opened in the main process, with its kept records (agents, tasks, notes, script) when it has them.
// A project just started lists no scenes until the director breaks the story down.
export async function folderWorkspace(root: string, text: Text): Promise<Workspace> {
  const { format, scene } = await bridge.getProjectStart()
  const worker = await bridge.getProjectWorker(root)
  const kept = KeptRecordsSchema.safeParse(await bridge.loadRecords(root))
  const records = kept.success ? kept.data : null
  const first = scene && fromSample(scene)
  const ws = makeWorkspace(
    {
      project: {
        id: root,
        title: await bridge.projectName(root),
        source: 'folder',
        root,
        ...(worker ? { worker } : {}),
        style: records?.look?.style ?? '',
        music: records?.look?.music ?? '',
        ...(records?.look?.original ? { original: records.look.original } : {}),
        ...(records?.look?.stands ? { stands: records.look.stands } : {}),
        ...(records?.look?.numbers ? { numbers: records.look.numbers } : {}),
        format,
      },
      scenes: records
        ? records.scenes.map((x) => ({ ...x, files: null }))
        : !first
          ? []
          : [
              {
                id: first.file.id,
                title: text('scene.numbered', { n: 1 }),
                summary: '',
                music: '',
                light: '',
                set: null,
                files: { scene: first.file, prefabs: first.prefabs },
                lightCues: [],
              },
            ],
      agents: records ? [...startingCrew(text).filter((d) => !records.agents.some((a) => a.template === d.template)), ...records.agents] : startingCrew(text),
      ...(records?.withoutActor ? { withoutActor: records.withoutActor } : {}),
      // A run lives only as long as the window that started it, so a task kept as still running was cut off when
      // ForeLens closed; its agent takes it up again, told so by the result it carries.
      tasks: records ? records.tasks.map((k) => (k.status === 'in_progress' ? { ...k, status: 'queued' as const, result: text('task.interrupted') } : k)) : [],
      messages: await bridge.loadChat(root),
      queue: [],
      annotations: records ? records.annotations : [],
      pages: records ? records.pages : [],
      steps: records ? records.steps : [],
      // A generated file used to be called by its whole file name.
      assets: records ? records.assets.map((a) => (a.url && a.label === fileName(decodeURIComponent(a.url)) ? { ...a, label: titleOf(a.label) } : a)) : [],
      // A version asked for in the window used to be kept before there was a video of it.
      generations: records ? records.generations.filter((g) => g.status !== 'generating') : [],
      outputs: {},
      script: records
        ? records.script
        : { sections: !first ? [] : [{ sceneId: first.file.id, blocks: [{ type: 'sceneHeading', text: text('scene.numbered', { n: 1 }) }] }] },
      notifications: [],
    },
    text,
  )
  // Files generated before the library kept them, or while no window was there to hear of them.
  const files = (await bridge.madeFiles(root))
    .filter((f) => f.path.startsWith('generated/'))
    .sort((a, b) => a.at - b.at)
    .map(({ url, path }) => ({ url, title: titleOf(path) }))
  return workspaceReducer(ws, { type: 'addToLibrary', files })
}
