import type { Settings } from '../../shared/settings.js'
import type { ExportTarget } from '../../shared/export-plan.js'
import type { ProjectProblem } from '../../shared/project-problem.js'
import type { SceneBundle } from '../../shared/scene-file.js'

export type AppSettings = Settings

interface ForeLensBridge {
  version: number
  getSettings(): Promise<AppSettings>
  setSettings(settings: AppSettings): Promise<AppSettings>
  // Why the project did not open, or null when it did.
  getProblem(): Promise<ProjectProblem | null>
  getScene(): Promise<SceneBundle>
  getAudio(file: string): Promise<Uint8Array>
  saveExport(target: ExportTarget, bytes: Uint8Array): Promise<string>
  // Ask for a folder and make it the open project; the window reloads when the project changes, and the open
  // project stays when the folder cannot be used.
  newProject(): Promise<ProjectProblem | null>
  openProject(): Promise<ProjectProblem | null>
}

export const bridge = (window as unknown as { forelens: ForeLensBridge }).forelens
