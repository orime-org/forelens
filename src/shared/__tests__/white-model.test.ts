import { describe, expect, it } from 'vitest'
import { modelProblem, STORY_VIDEO, WORDS_VIDEO } from '../film-models.js'
import {
  brokenShot,
  clipsBeside,
  joinedInside,
  madeOfStretch,
  recordingFile,
  shotsNotHeld,
  whiteFramesIn,
  whiteModelProblem,
  type StagedScene,
} from '../workspace/white-model.js'

const scene = (id: string, more: Partial<StagedScene> = {}): StagedScene => ({
  id,
  mark: 'aaaaaaaa',
  problems: 0,
  broken: 0,
  seconds: 12,
  mixed: false,
  shots: [{ shotId: 'r1', startFrame: 0, endFrame: 48 }],
  fps: 24,
  ...more,
})
const whole = (id: string, mark = 'aaaaaaaa'): string => recordingFile(id, undefined, 'white', '', mark)
const clip = (id: string, file = `generated/${id}.mp4`): { file: string; from: string[] } => ({ file, from: [whole(id, 'bbbbbbbb'), 'generated/mei.png'] })

describe('the white model before a clip', () => {
  it('goes step by step: a sound scene, the one model, a recording of the scene as it is now in the input', () => {
    const [s1, input] = [scene('s1'), { videos: [`./${whole('s1')}`] }]
    expect(whiteModelProblem([scene('s1', { problems: 2 })], input, STORY_VIDEO, [], [])).toContain('2 open for s1')
    expect(whiteModelProblem([scene('s1', { broken: null })], input, STORY_VIDEO, [], [])).toContain('Nobody has judged yet')
    expect(whiteModelProblem([scene('s1', { broken: 3 })], input, STORY_VIDEO, [], [])).toContain('3 changes in s1')
    expect(whiteModelProblem([s1], { image: 'generated/first.png' }, WORDS_VIDEO, [], [])).toContain('would never see the white model')
    for (const videos of [undefined, [whole('s1', 'bbbbbbbb')], [recordingFile('s1', undefined, 'depth', '', 'aaaaaaaa')]])
      expect(whiteModelProblem([s1], { videos }, STORY_VIDEO, [], [])).toContain('missing: renders/s1/cut-white-aaaaaaaa.mp4')
    expect(whiteModelProblem([s1], input, STORY_VIDEO, [], [])).toBeNull()
  })
  it('makes a scene whole that fits in one clip, and a stretch of one that does not or is being mended', () => {
    const input = { videos: [recordingFile('s1', undefined, 'white', '-0-48', 'aaaaaaaa')] }
    const ask = (s: StagedScene, made: { file: string; from: string[] }[] = [], again?: string): string | null =>
      whiteModelProblem([s], input, STORY_VIDEO, made, [], again)
    expect(ask(scene('s1'))).toContain('Make s1 whole')
    expect(ask(scene('s1', { seconds: 41 }))).toBeNull()
    expect(ask(scene('s1', { mixed: true }))).toBeNull()
    expect(ask(scene('s1'), [clip('s1')], 'The door is too low: raised in the set')).toBeNull()
  })
  it('waits with the second scene until a clip was held against its white model, and asks what was wrong before a scene is made again', () => {
    const ask = (id: string, held: string[], again?: string): string | null =>
      whiteModelProblem([scene(id)], { videos: [whole(id)] }, STORY_VIDEO, [clip('s1')], held, again)
    expect(ask('s2', [])).toContain('One scene first: s1')
    expect(ask('s2', ['generated/s1.mp4'])).toBeNull()
    expect(ask('s1', [])).toContain('Say in `again`')
    expect(ask('s1', [], 'He turned the wrong way')).toBeNull()
  })
  it('knows which shots of a clip nobody held against the white model', () => {
    const shots = [
      { shotId: 'r1', startFrame: 0, endFrame: 48 },
      { shotId: 'r2', startFrame: 48, endFrame: 96 },
      { shotId: 'r3', startFrame: 96, endFrame: 120 },
    ]
    const all = madeOfStretch(['generated/mei.png', whole('s1')])!
    expect(all).toEqual({ scene: 's1', from: 0, to: Infinity })
    expect(shotsNotHeld(shots, all, [1.9, 4.5], 24)).toEqual(['r2'])
    expect(shotsNotHeld(shots, all, [0, 2, 4], 24)).toEqual([])
    const part = madeOfStretch([recordingFile('s1', undefined, 'white', '-48-96', 'aaaaaaaa')])!
    expect(shotsNotHeld(shots, part, [], 24)).toEqual(['r2'])
    expect(shotsNotHeld(shots, part, [0.5], 24)).toEqual([])
    expect(madeOfStretch(['generated/mei.png'])).toBeNull()
    // One held on its last picture is still that stretch.
    expect(madeOfStretch([recordingFile('s1', undefined, 'white', '-48-96-tail-held', 'aaaaaaaa')])).toEqual(part)
  })
  it('makes every shot in one piece: no stretch breaks off inside one, and no two parts are joined inside one', () => {
    const shots = [
      { shotId: 'r1', startFrame: 0, endFrame: 96 },
      { shotId: 'r2', startFrame: 96, endFrame: 288 },
      { shotId: 'long', startFrame: 288, endFrame: 1200 },
    ]
    const s = scene('s1', { seconds: 50, shots })
    expect([brokenShot(s, 0, 96), brokenShot(s, 0, 120), brokenShot(s, 90, 288), brokenShot(s, 288, 800)]).toEqual([undefined, undefined, undefined, undefined])
    expect([brokenShot(s, 0, 200), brokenShot(s, 120, 288)]).toEqual(['r2', 'r2'])
    expect(whiteModelProblem([s], { videos: [recordingFile('s1', undefined, 'white', '-120-288', 'aaaaaaaa')] }, STORY_VIDEO, [], [])).toContain(
      'only a part of shot r2',
    )
    expect([joinedInside(s, 96, 96), joinedInside(s, 104, 96), joinedInside(s, 80, 110), joinedInside(s, 800, 800)]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ])
    expect([joinedInside(s, 200, 200), joinedInside(s, 150, 220)]).toEqual(['r2', 'r2'])
  })
  it('takes the models of the film only', () => {
    expect(modelProblem(STORY_VIDEO)).toBeNull()
    expect(modelProblem('wan-3.0-reference-to-video')).toContain('wan-3.0-reference-to-video is none of them')
    expect(modelProblem('toString')).not.toBeNull()
  })
})

it('knows a picture taken out of a white-model video, whose colours a painting keeps', () => {
  const made = [
    { file: 'renders/frames/cut-white-279-538-b979ba4a-0.jpg', from: ['renders/s1/cut-white-279-538-b979ba4a.mp4'] },
    { file: 'renders/frames/Clip-1-last.jpg', from: ['generated/Clip-1.mp4'] },
    { file: 'renders/s1/cut-frame-279.jpg' },
  ]
  expect(whiteFramesIn(made, [...made.map((m) => m.file), 'generated/other.png'])).toEqual([made[0]!.file])
})

describe('the clips one is cut to', () => {
  const clip = (file: string, scene: string, from: number, to: number) => ({
    file,
    from: [recordingFile(scene, undefined, 'white', `-${from}-${to}`, 'aaaaaaaa')],
  })

  it('are the last made of the same scene that show the frame before and the frame after', () => {
    const made = [
      clip('old.mp4', 's1', 0, 100),
      clip('whole.mp4', 's1', 72, 360),
      clip('other.mp4', 's2', 0, 360),
      { file: 'still.png', from: clip('x', 's1', 0, 360).from },
      clip('own.mp4', 's1', 156, 300),
    ]
    expect(clipsBeside({ scene: 's1', from: 156, to: 300 }, made, ['own.mp4'])).toEqual([
      { file: 'whole.mp4', side: 'before', at: 83 },
      { file: 'whole.mp4', side: 'after', at: 228 },
    ])
    expect(clipsBeside({ scene: 's1', from: 0, to: 360 }, made)).toEqual([])
    // One of the whole scene is noted without its last frame, and is nothing that comes after the scene's end.
    const all = { file: 'all.mp4', from: [recordingFile('s1', undefined, 'white', '', 'aaaaaaaa')] }
    expect(clipsBeside({ scene: 's1', from: 300, to: 360 }, [all], [], 360)).toEqual([{ file: 'all.mp4', side: 'before', at: 299 }])
  })
})
