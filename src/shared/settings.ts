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
  // The user has picked the projects folder in the new-project dialog at least once; until then it asks with no folder filled in.
  projectsDirChosen: z.boolean().default(false),
})
export type Settings = z.infer<typeof SettingsSchema>
