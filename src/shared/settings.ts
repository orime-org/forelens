import { z } from 'zod'
import { LOCALES } from './locales.js'

// App preferences, shared by the main process (which stores them) and the renderer (which shows them).
export const SettingsSchema = z.object({
  language: z.enum(LOCALES).nullable(),
  theme: z.enum(['system', 'light', 'dark']),
  // The project folder opened last; the app opens it again on start.
  lastProject: z.string().nullable().default(null),
})
export type Settings = z.infer<typeof SettingsSchema>
