import { describe, expect, it } from 'vitest'
import { idColor } from '../id-buffer.js'

describe('idColor', () => {
  it('gives each entity a distinct colour other than the black background', () => {
    const colors = Array.from({ length: 1000 }, (_, i) => idColor(i + 1))
    expect(new Set(colors).size).toBe(1000)
    expect(colors).not.toContain(0)
  })
})
