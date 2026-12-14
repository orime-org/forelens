import type { Settings } from '../../shared/settings.js'
import type { ExportTarget } from '../../shared/export-plan.js'
import type { ProjectOpenResult, ProjectProblem } from '../../shared/project-problem.js'
import type { SceneBundle } from '../../shared/scene-file.js'

export type AppSettings = Settings

interface ForeLensBridge {
  version: number
  getSettings(): Promise<AppSettings>
  setSettings(settings: AppSettings): Promise<AppSettings>
  // The project folder open in the main process, or why the remembered one could not be opened.
  getProjectState(): Promise<{ root: string | null; problem: ProjectProblem | null }>
  getScene(): Promise<SceneBundle>
  getAudio(file: string): Promise<Uint8Array>
  // root is the folder of the project the export started in; null asks where to save. Resolves to null when cancelled.
  saveExport(root: string | null, target: ExportTarget, bytes: Uint8Array): Promise<string | null>
  // Ask for a name and a place in a save dialog and create the project as a new folder there, in place; null when the
  // user cancelled.
  newProject(): Promise<ProjectOpenResult | null>
  // Ask for an existing project folder and open it, in place; null when the user cancelled.
  openProject(): Promise<ProjectOpenResult | null>
  // The window moved to the sample or a project that lives in memory: the folder project closes and is forgotten.
  closeProject(): Promise<void>
  // Goes back to a project folder opened earlier in this run.
  reopenProject(root: string): Promise<ProjectOpenResult>
  // Asks where new project folders go; null when the user cancels.
  pickProjectsDir(): Promise<string | null>
  // Shown by the system only while the window is not in front; resolves to whether it was shown.
  notify(note: { id: string; title: string; body: string }): Promise<boolean>
  onNotificationOpen(listener: (id: string) => void): () => void
  pathForFile(file: File): string
}

export const bridge = (window as unknown as { forelens: ForeLensBridge }).forelens

// An error from the main process without the wrapper Electron adds around it.
export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
