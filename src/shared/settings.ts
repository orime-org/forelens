import { z } from 'zod'
import { LOCALES } from './locales.js'

export const DEFAULT_AGENT_MODEL = 'deepseek/deepseek-v4.1-flash-1017'

// App preferences, shared by the main process (which stores them) and the renderer (which shows them).
export const SettingsSchema = z.object({
  language: z.enum(LOCALES).nullable(),
  theme: z.enum(['system', 'light', 'dark']),
  // The project folder opened last; the app opens it again on start.
  lastProject: z.string().nullable().default(null),
  // The first-run setup was finished or skipped with the sample; until then the window opens on it.
  setupDone: z.boolean().default(false),
  // Who does the work: the user's Claude or ChatGPT membership, or the agent that comes with ForeLens on the gateway key.
  worker: z.enum(['claude', 'chatgpt', 'apiKey']).nullable().default(null),
  // The gateway model the agent that comes with ForeLens thinks with.
  agentModel: z.string().min(1).default(DEFAULT_AGENT_MODEL),
  // Where new project folders go; the main process fills in ~/ForeLens until the user picks another place.
  projectsDir: z.string().min(1).nullable().default(null),
  // Every project folder created or opened, newest first, shown as cards on the home page.
  recentProjects: z.array(z.string().min(1)).default([]),
})
export type Settings = z.infer<typeof SettingsSchema>
