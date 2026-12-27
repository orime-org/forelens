import { describe, expect, it } from 'vitest'
import { binOf, modelOf, programOf, readRegistry, WorkerSchema } from '../agents.js'

const agent = (id: string, distribution: object): object => ({ id, name: id, version: '1.0.0', distribution })
const archive = { archive: 'https://example.com/a.tar.gz', cmd: './a' }

describe('the list of agents', () => {
  it('keeps what this computer can run and leaves out the rest and what it cannot read', () => {
    const raw = {
      agents: [
        agent('here', { binary: { 'darwin-aarch64': archive } }),
        agent('elsewhere', { binary: { 'linux-x86_64': archive } }),
        agent('npm', { npx: { package: '@a/b@1.0.0', args: ['--acp'] } }),
        agent('codex-acp', { npx: { package: 'x' } }),
        agent('../escape', { npx: { package: 'x' } }),
        agent('plain-http', { binary: { 'darwin-aarch64': { ...archive, archive: 'http://example.com/a' } } }),
        agent('option', { npx: { package: '--global' } }),
        { something: 'new' },
      ],
    }
    expect(readRegistry(raw, 'darwin-aarch64').map((a) => a.id)).toEqual(['here', 'npm'])
  })

  it('picks the command of a package as npx does', () => {
    expect(binOf('@a/b', './cli.js')).toBe('./cli.js')
    expect(binOf('@a/b', { other: 'o.js', b: 'b.js' })).toBe('b.js')
    expect(binOf('a', { only: 'o.js' })).toBe('o.js')
  })

  it('finds the models an agent offers, in groups or not', () => {
    const a = { value: 'a', name: 'A' }
    const option = (options: unknown): Record<string, unknown> => ({
      configOptions: [
        { id: 'mode', category: 'mode', type: 'select', currentValue: 'x', options: [] },
        { id: 'm', category: 'model', type: 'select', currentValue: 'a', options },
      ],
    })
    expect(modelOf(option([a]))).toEqual({ option: 'm', current: 'a', choices: [a] })
    expect(modelOf(option([{ group: 'g', name: 'G', options: [a] }]))).toEqual({ option: 'm', current: 'a', choices: [a] })
    expect(modelOf({})).toBeNull()
  })

  it('reads who does the work', () => {
    expect(programOf('chatgpt')).toBe('codex')
    expect(programOf('opencode')).toBe('opencode')
    expect(WorkerSchema.safeParse('apiKey').success).toBe(false)
    expect(WorkerSchema.safeParse('../x').success).toBe(false)
  })
})
