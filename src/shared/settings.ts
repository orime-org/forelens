import { z } from 'zod'
import { WorkerSchema } from './agents.js'
import { LOCALES } from './locales.js'

const SoftwareSchema = z.object({ id: z.string().min(1), name: z.string().min(1) })
export type Software = z.infer<typeof SoftwareSchema>
// App preferences, shared by the main process (which stores them) and the renderer (which shows them).
export const SettingsSchema = z.object({
  language: z.enum(LOCALES).nullable(),
  theme: z.enum(['system', 'light', 'dark']),
  // The project folder opened last; the app opens it again on start.
  lastProject: z.string().nullable().default(null),
  // The first-run setup was finished or skipped with the sample; until then the window opens on it.
  setupDone: z.boolean().default(false),
  // The agent picked last, preselected for the next new project; each project keeps its own.
  worker: WorkerSchema.nullable().catch(null).default(null),
  // Where the last project folder was picked, which the next pick starts from; ~/ForeLens until then.
  projectsDir: z.string().min(1).nullable().default(null),
  // Every project folder created or opened, newest first, shown as cards on the home page.
  recentProjects: z.array(z.string().min(1)).default([]),
  // The other software on this computer the crew may operate without asking, by the system's name for it.
  software: z.array(SoftwareSchema).default([]),
  // Folders and files outside the projects the crew may use without asking.
  files: z.array(z.string().min(1)).default([]),
})
export type Settings = z.infer<typeof SettingsSchema>
