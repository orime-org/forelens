import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { exportFileName, ExportTargetSchema, type ExportTarget } from '../shared/export-plan.js'
import type { Maker } from '../shared/edit-version.js'
import type { ProjectProblem } from '../shared/project-problem.js'
import { IntentOperationSchema } from '../shared/operations.js'
import { WaiverSchema } from '../shared/physics.js'
import { emptySample } from '../shared/samples/empty.js'
import { SYSTEM_FILES } from '../shared/system-files.js'
import { WorldSchema } from '../shared/world.js'
import { NewerProjectError, saveFilm } from './project-store.js'
import { openSceneProject, seedProject, type SceneProject, type TaskInput } from './scene-store.js'
import { loadSettings, saveSettings } from './settings.js'

// The scene of a folder made before the director's scenes had folders of their own; a new folder has none.
export const SCENE_ID = 'reading'

interface Opened {
  root: string
  project: SceneProject
}

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error))

// Every change record belongs to a task; what the user does by hand is a task of its own.
const byUser = (content: string): TaskInput => ({ id: randomUUID(), source: 'user', assignedBy: 'user', agentId: 'user', content })

// The real project folder the window shows, if any. The sample film and a project made on the home page live in the
// renderer only, so the host can also have no project open; switching happens in place, without reloading the window.
export class ProjectHost {
  private current: Opened | null = null
  private problem: ProjectProblem | null = null
  // Every folder opened this run: an export started in one of them is saved there even after a switch.
  private readonly opened = new Set<string>()

  constructor(private readonly userData: string) {}

  start(): void {
    const remembered = loadSettings(this.userData).lastProject
    if (!remembered) return
    const result = this.read(remembered, false)
    if ('problem' in result) this.problem = result.problem
    else this.current = result
  }

  state(): { root: string | null; problem: ProjectProblem | null } {
    return { root: this.current?.root ?? null, problem: this.problem }
  }

  project(): SceneProject {
    if (!this.current) throw new Error('no project folder is open')
    return this.current.project
  }

  // What the user changes in the window goes into the folder it was shown from, and nowhere else.
  private projectAt(root: unknown, sceneId?: string): SceneProject {
    if (this.current?.root !== root) throw new Error(`${String(root)} is not the open project`)
    if (sceneId !== undefined && !this.project().has(sceneId)) throw new Error(`${sceneId} is not a scene of this project`)
    return this.project()
  }

  addWaiver(root: unknown, sceneId: string, raw: unknown): void {
    const waiver = WaiverSchema.parse(raw)
    this.projectAt(root, sceneId).addWaiver(sceneId, byUser(waiver.reason), waiver)
  }

  removeWaiver(root: unknown, sceneId: string, waiverId: string): void {
    this.projectAt(root, sceneId).removeWaiver(sceneId, byUser(`remove story reason ${waiverId}`), waiverId)
  }

  // An action the user changed in the window: a pace, a duration or a path.
  applyOperation(root: unknown, sceneId: string, raw: unknown): void {
    const op = IntentOperationSchema.parse(raw)
    this.projectAt(root, sceneId).applyOperation(sceneId, byUser(`change ${op.id ?? op.op} of ${op.entityId}`), op)
  }

  // Whether a video model or an agent's code makes a shot, picked by the user on the storyboard.
  setShotMaker(root: unknown, sceneId: string, cutId: string, shotId: string, maker: Maker): void {
    this.projectAt(root, sceneId).setShotMaker(sceneId, byUser(`shot ${shotId} of ${cutId} is made by ${maker}`), cutId, shotId, maker)
  }

  saveWorld(root: unknown, world: unknown): void {
    this.projectAt(root).saveWorld(WorldSchema.parse(world))
  }

  savePictureSize(root: unknown, width: number, height: number): void {
    this.projectAt(root).savePictureSize(width, height)
  }

  // Opens (seed: creates) the folder; the open project stays until the next one reads back and is remembered.
  open(root: string, seed = false): ProjectProblem | null {
    const result = this.read(root, seed)
    if ('problem' in result) return result.problem
    try {
      const settings = loadSettings(this.userData)
      saveSettings(this.userData, {
        ...settings,
        lastProject: result.root,
        recentProjects: [result.root, ...settings.recentProjects.filter((r) => r !== result.root)],
      })
    } catch (error) {
      result.project.close()
      throw error
    }
    this.current?.project.close()
    this.current = result
    this.problem = null
    return null
  }

  // Goes back to a folder opened earlier in this run, kept in the window's project list.
  reopen(rawRoot: string): ProjectProblem | null {
    const root = resolve(rawRoot)
    if (!this.opened.has(root)) throw new Error(`only a project opened in this run can be reopened: ${root}`)
    return this.open(root)
  }

  // The window moved to the sample or to a project that lives in memory: no folder is open and none is remembered.
  close(): void {
    this.current?.project.close()
    this.current = null
    this.problem = null
    saveSettings(this.userData, { ...loadSettings(this.userData), lastProject: null })
  }

  exportsOf(root: string): string {
    const folder = resolve(root)
    if (!this.opened.has(folder)) throw new Error(`exports are saved only into a project opened in this run: ${folder}`)
    return join(folder, 'exports')
  }

  saveExport(root: string, rawTarget: unknown, bytes: Uint8Array, srt: string | null = null): string {
    const dir = this.exportsOf(root)
    const target: ExportTarget = ExportTargetSchema.parse(rawTarget)
    mkdirSync(dir, { recursive: true })
    const file = join(dir, exportFileName(target, new Date()))
    saveFilm(file, bytes, srt)
    return file
  }

  dispose(): void {
    this.current?.project.close()
  }

  // As at start: nothing open from before, then the project the settings remember.
  restart(): void {
    this.dispose()
    this.current = null
    this.problem = null
    this.opened.clear()
    this.start()
  }

  // Opening succeeds only when the scene reads back. Seeds a new film only when asked: a remembered folder that lost
  // its project is reported.
  private read(rawRoot: string, seed: boolean): Opened | { problem: ProjectProblem } {
    const root = resolve(rawRoot)
    const exists = existsSync(join(root, 'project.json'))
    if (!exists && !seed) return { problem: { code: 'moved', path: rawRoot } }
    if (exists && seed) return { problem: { code: 'alreadyProject', path: root } }
    if (!exists) {
      try {
        // A new project goes only where nothing of the user's is; a name taken by a file fails here (ENOTDIR).
        if (existsSync(root) && readdirSync(root).some((name) => !SYSTEM_FILES.has(name))) return { problem: { code: 'notEmpty', path: root } }
        seedProject(root, emptySample(), true)
      } catch (error) {
        return { problem: { code: 'notCreated', path: root, detail: reason(error) } }
      }
    }
    let project: SceneProject | null = null
    try {
      project = openSceneProject(root)
      if (project.has(SCENE_ID)) project.bundle(SCENE_ID)
      this.opened.add(root)
      return { root, project }
    } catch (error) {
      project?.close()
      if (error instanceof NewerProjectError) return { problem: { code: 'newerVersion', path: root } }
      return { problem: { code: 'unreadable', path: root, detail: reason(error) } }
    }
  }
}
