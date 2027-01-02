import { describe, expect, it } from 'vitest'
import { cutsOf, GREY, movesIn, movesWords, stepBetween, type Step } from '../camera-moves.js'

// A picture of many soft spots, seen with the camera so far to the right and down, in widths of it, and so near. `man`: a
// dark block that stands so far across it, whatever the camera does.
const seen = (x: number, y: number, near: number, { man, light = 1 }: { man?: number; light?: number } = {}): Float32Array =>
  Float32Array.from({ length: GREY.width * GREY.height }, (_, i) => {
    const [px, py] = [((i % GREY.width) + 0.5) / GREY.width - 0.5, (Math.floor(i / GREY.width) + 0.5 - GREY.height / 2) / GREY.width]
    if (man !== undefined && Math.abs(px - man) < 0.09) return 20
    const [u, v] = [px / near + x, py / near + y]
    return light * (120 + 40 * Math.sin(u * 21 + Math.sin(v * 9)) + 35 * Math.cos(v * 27 + u * 5) + 20 * Math.sin((u + v) * 47))
  })

describe('a step of the camera', () => {
  it('is measured to a small part of the picture, with somebody walking the other way before it', () => {
    const still = stepBetween(seen(0, 0, 1, { man: -0.1 }), seen(0, 0, 1, { man: -0.05 }))
    expect(Math.hypot(still.x, still.y, still.larger - 1)).toBeLessThan(0.002)
    const step = stepBetween(seen(0, 0, 1, { man: -0.1 }), seen(0.03, -0.01, 1.02, { man: -0.14 }))
    expect(step.x).toBeCloseTo(0.03, 2)
    expect(step.y).toBeCloseTo(-0.01, 2)
    expect(step.larger).toBeCloseTo(1.02, 2)
  })
  it('is none when only the light changes', () => {
    const dark = stepBetween(seen(0, 0, 1), seen(0, 0, 1, { light: 0.5 }))
    expect(Math.hypot(dark.x, dark.y, dark.larger - 1)).toBeLessThan(0.002)
  })
  it('is not made up where two pictures have nothing in common', () => {
    const noise = Float32Array.from({ length: GREY.width * GREY.height }, (_, i) => ((i * 7919) % 251) + 2)
    expect(stepBetween(seen(0, 0, 1), noise).sure).toBeLessThan(0.75)
  })
})

describe('the moves of a shot', () => {
  const steps = (of: (s: number) => Partial<Step>): Step[] =>
    Array.from({ length: 60 }, (_, i) => ({ at: (i + 1) / 12, x: 0, y: 0, larger: 1, sure: 1, alike: 1, own: 0, ...of(i / 12) }))
  it('are told with their seconds, and one that turns round is two', () => {
    const { moves } = movesIn(
      steps((s) => (s >= 1 && s < 2 ? { x: 0.02 } : s >= 2 && s < 3 ? { x: -0.02 } : {})),
      0,
      5,
    )
    expect(moves).toHaveLength(2)
    expect(moves[0]!.x).toBeGreaterThan(0.15)
    expect(moves[1]!.x).toBeLessThan(-0.15)
    expect(moves[0]!.from).toBeGreaterThan(0.6)
    expect(moves[0]!.from).toBeLessThan(1.1)
  })
  it('are none where the camera only trembles, which is told apart', () => {
    const { moves, shake } = movesIn(
      steps((s) => ({ x: Math.round(s * 12) % 2 ? 0.006 : -0.006 })),
      0,
      5,
    )
    expect(moves).toEqual([])
    expect(shake).toBeGreaterThan(4)
  })
  it('are told apart from what moves in the picture, which is only said while the camera stands', () => {
    const walks = stepBetween(seen(0, 0, 1, { man: -0.1 }), seen(0, 0, 1, { man: -0.05 })).own
    expect(walks).toBeGreaterThan(0.03)
    expect(stepBetween(seen(0, 0, 1), seen(0, 0, 1)).own).toBe(0)
    const told = (of: (s: number) => Partial<Step>): string => movesWords(movesIn(steps(of), 0, 5))
    expect(told(() => ({ own: 0.08 }))).toBe('the camera stands still; up to 8% of what is seen moves by itself')
    expect(told(() => ({}))).toBe('the camera stands still; hardly anything in the picture moves')
    expect(told(() => ({ x: 0.02, own: 0.2 }))).not.toContain('itself')
  })
})

describe('the cuts of a film', () => {
  // Two seconds at 24 pictures; `step` and `alike` where they are not those of a still shot.
  const film = (step: Record<number, number>, alike: Record<number, number>): number[] =>
    cutsOf(
      Array.from({ length: 48 }, (_, i) => ({ at: (i + 1) / 24, step: step[i + 1] ?? 0.5, over: step[i + 1] ?? 0.5 })),
      Array.from({ length: 24 }, (_, i) => ({ at: (i + 1) / 12, x: 0, y: 0, larger: 1, sure: 1, alike: alike[i + 1] ?? 0.9, own: 0 })),
    )
  it('are found between two views of much the same light, at the very picture', () => {
    expect(film({ 23: 12 }, { 12: 0.02 })).toEqual([23 / 24])
  })
  it('are none where only a lamp goes out, nor in a fast turn', () => {
    expect(film({ 24: 40 }, { 12: 0.8 })).toEqual([])
    expect(film({}, { 11: 0.05, 12: 0.02, 13: 0.04 })).toEqual([])
  })
})
