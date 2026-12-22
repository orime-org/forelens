import { z } from 'zod'
import { LOCALES } from './locales.js'

// App preferences, shared by the main process (which stores them) and the renderer (which shows them).
export const SettingsSchema = z.object({
  language: z.enum(LOCALES).nullable(),
  theme: z.enum(['system', 'light', 'dark']),
  // The project folder opened last; the app opens it again on start.
  lastProject: z.string().nullable().default(null),
  // The first-run setup was finished or skipped with the sample; until then the window opens on it.
  setupDone: z.boolean().default(false),
  // Who does the work: the user's Claude or ChatGPT membership, or an API key or our gateway.
  worker: z.enum(['claude', 'chatgpt', 'apiKey']).nullable().default(null),
  // Where new project folders go; the main process fills in ~/ForeLens until the user picks another place.
  projectsDir: z.string().min(1).nullable().default(null),
  // Every project folder created or opened, newest first, shown as cards on the home page.
  recentProjects: z.array(z.string().min(1)).default([]),
})
export type Settings = z.infer<typeof SettingsSchema>
