import { expect, it } from 'vitest'
import { heard, running, sayToAgent, unheard } from '../agent-work.js'

it('knows while an agent has not read what was said to it in its turn', async () => {
  let taken = true
  running.set('r', { kill: () => undefined, say: () => Promise.resolve(taken) })
  expect(unheard('r')).toBe(false)
  expect(await sayToAgent('r', 'wait')).toBe(true)
  expect(unheard('r')).toBe(true)
  heard('r', () => undefined)
  expect(unheard('r')).toBe(false)
  taken = false
  expect(await sayToAgent('r', 'too late')).toBe(false)
  expect(unheard('r')).toBe(false)
  expect(await sayToAgent('nobody', 'x')).toBe(false)
  running.delete('r')
})
