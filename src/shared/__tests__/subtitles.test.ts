import { describe, expect, it } from 'vitest'
import type { Sound } from '../sound.js'
import { broken, changed, cuesOf, plannedSpans, saidIn, srtOf, untranslated, type SubtitleLine } from '../subtitles.js'

const line = (id: string, startFrame: number, text: string): Sound => ({ id, track: 'dialogue', speaker: 'Lin', text, startFrame })
const LONG = '那年冬天特别冷，我一个人走了很远的路，才走到这家店门口，结果灯已经关了。'

describe('broken', () => {
  it('leaves a short line whole and breaks a long one where the sentence breathes', () => {
    expect(broken('师傅，我爷爷的表，还能走吗？')).toEqual(['师傅，我爷爷的表，还能走吗？'])
    expect(broken(LONG)).toEqual(['那年冬天特别冷，我一个人走了很远的路，', '才走到这家店门口，结果灯已经关了。'])
  })
  it('breaks between words where nothing breathes, and never loses any', () => {
    const text = 'nobody had told me that the old station would be closed for the whole winter this year'
    expect(broken(text).length).toBeGreaterThan(1)
    expect(broken(text).join(' ')).toBe(text)
    expect(broken('啊'.repeat(70)).join('')).toBe('啊'.repeat(70))
  })
})

// Seconds of a room with a hum, and a voice wherever `spans` say.
const room = (seconds: number, spans: [number, number][]): Float32Array => {
  const rate = 16000
  return Float32Array.from({ length: seconds * rate }, (_, i) => {
    const at = i / rate
    const speaks = spans.some(([from, to]) => at >= from && at < to)
    return (
      0.004 * Math.sin(2 * Math.PI * 60 * at) +
      0.001 * Math.sin(i * i) +
      (speaks ? 0.2 * Math.sin(2 * Math.PI * 220 * at) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * at)) : 0)
    )
  })
}

describe('saidIn', () => {
  it('finds lines that are said later than they were planned, over their pauses', () => {
    const planned = plannedSpans([line('a', 24, '师傅，我爷爷的表，还能走吗？'), line('b', 144, '放这儿，我看看。')], 24)
    const said = saidIn(
      [
        room(12, [
          [1.6, 2.4],
          [2.8, 4.7],
          [7, 8.6],
        ]),
      ],
      16000,
      planned,
    )
    expect(said.a!.from).toBeCloseTo(1.6, 0)
    expect(said.a!.to).toBeCloseTo(4.7, 0)
    expect(said.b!.from).toBeCloseTo(7, 0)
    expect(said.b!.to).toBeCloseTo(8.6, 0)
  })
  it('leaves a line where it was planned when no voice is heard near it', () => {
    const planned = plannedSpans([line('a', 24, '你好吗？')], 24)
    expect(saidIn([room(4, [])], 16000, planned)).toEqual(planned)
  })
})

describe('cuesOf', () => {
  const sounds = [line('a', 0, LONG), line('b', 240, '走吧。')]
  const said = { a: { from: 1, to: 8 }, b: { from: 8.1, to: 8.6 } }
  it('shares the time of a line among its parts, lets each stand long enough, and never over the next', () => {
    const cues = cuesOf(sounds, undefined, 'preview', said)
    expect(cues.map((c) => [c.line, c.part])).toEqual([
      ['a', 0],
      ['a', 1],
      ['b', 0],
    ])
    expect(cues[0]!.from).toBe(1)
    expect(cues[0]!.to).toBe(cues[1]!.from)
    expect(cues[1]!.to).toBe(8.1)
    expect(cues[2]!.to).toBeCloseTo(9.1)
  })
  it('keeps what was moved by hand for that video only, and what was written until the line itself changes', () => {
    const cues = cuesOf(sounds, undefined, 'one.mp4', said)
    const kept: SubtitleLine[] = [changed(sounds, cues, cues[2]!, 'one.mp4', { span: { from: 9, to: 9.5 } }, true)]
    expect(cuesOf(sounds, kept, 'one.mp4', said)[2]).toMatchObject({ from: 9, to: 9.5 })
    expect(cuesOf(sounds, kept, 'two.mp4', said)[2]!.from).toBe(8.1)
    const words = [changed(sounds, cues, cues[2]!, 'one.mp4', { words: { text: '走吧。', second: "Let's go." } }, false)]
    expect(cuesOf(sounds, words, 'two.mp4', said)[2]).toMatchObject({ from: 8.1, second: "Let's go." })
    expect(untranslated(sounds, words)).toBe(2)
    const other = [sounds[0]!, line('b', 240, '我们走吧。')]
    expect(cuesOf(other, words, 'one.mp4', said)[2]).toMatchObject({ text: '我们走吧。', second: undefined })
  })
})

describe('srtOf', () => {
  it('numbers the subtitles in order of time, in the languages asked for', () => {
    const cues = [
      { line: 'b', part: 0, from: 3661.5, to: 3662.25, text: '走吧。' },
      { line: 'a', part: 0, from: 1, to: 2.0004, text: '你好。', second: 'Hello.' },
    ]
    expect(srtOf(cues, 'both')).toBe('1\n00:00:01,000 --> 00:00:02,000\n你好。\nHello.\n\n2\n01:01:01,500 --> 01:01:02,250\n走吧。\n')
    expect(srtOf(cues, 'second')).toContain('Hello.\n')
    expect(srtOf(cues, 'second')).not.toContain('你好')
  })
})
