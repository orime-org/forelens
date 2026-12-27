import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { ReportToSchema } from '../shared/workspace/records.js'

// The background work of a project that is not over, kept in its folder so that the agent hears of it when ForeLens was
// closed meanwhile. `asked`: what was to be done, in the words of who started it.
const JobsSchema = z.array(
  z.object({ id: z.string(), agentId: z.string(), title: z.string(), asked: z.string().optional(), reportTo: ReportToSchema.optional() }),
)
export type KeptJob = z.infer<typeof JobsSchema>[number]

const file = (root: string): string => join(root, '.forelens', 'jobs.json')
export function keptJobs(root: string): KeptJob[] {
  try {
    return JobsSchema.parse(JSON.parse(readFileSync(file(root), 'utf8')))
  } catch {
    return []
  }
}
export function keepJob(root: string, job: KeptJob, going: boolean): void {
  mkdirSync(join(root, '.forelens'), { recursive: true })
  writeFileSync(file(root), JSON.stringify([...keptJobs(root).filter((j) => j.id !== job.id), ...(going ? [job] : [])]))
}
