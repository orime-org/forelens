import { describe, expect, it } from 'vitest'
import { modelProblem, STORY_VIDEO, WORDS_VIDEO } from '../film-models.js'
import { madeOfStretch, recordingFile, shotsNotHeld, whiteModelProblem, type StagedScene } from '../workspace/white-model.js'

const scene = (id: string, more: Partial<StagedScene> = {}): StagedScene => ({ id, mark: 'aaaaaaaa', problems: 0, broken: 0, seconds: 12, mixed: false, ...more })
const whole = (id: string, mark = 'aaaaaaaa'): string => recordingFile(id, undefined, 'white', '', mark)
const clip = (id: string, file = `generated/${id}.mp4`): { file: string; from: string[] } => ({ file, from: [whole(id, 'bbbbbbbb'), 'generated/mei.png'] })

describe('the white model before a clip', () => {
  it('goes step by step: a sound scene, a recording agreed to as the scene is now, the one model, the video in the input', () => {
    const [s1, input] = [scene('s1'), { videos: [`./${whole('s1')}`] }]
    expect(whiteModelProblem([scene('s1', { problems: 2 })], input, STORY_VIDEO, [], [whole('s1')])).toContain('2 open for s1')
    expect(whiteModelProblem([scene('s1', { broken: null })], input, STORY_VIDEO, [], [whole('s1')])).toContain('Nobody has judged yet')
    expect(whiteModelProblem([scene('s1', { broken: 3 })], input, STORY_VIDEO, [], [whole('s1')])).toContain('3 changes in s1')
    expect(whiteModelProblem([s1], input, STORY_VIDEO, [], [])).toContain(`as it is now. Record the whole final cut with record_video (kind white, no camera, no stretch): ${whole('s1')}`)
    // Agreed to before the scene changed.
    expect(whiteModelProblem([s1], input, STORY_VIDEO, [], [whole('s1', 'bbbbbbbb')])).toContain('has not agreed')
    expect(whiteModelProblem([s1], { image: 'generated/first.png' }, WORDS_VIDEO, [], [whole('s1')])).toContain('would never see the white model')
    for (const videos of [undefined, [whole('s1', 'bbbbbbbb')], [recordingFile('s1', undefined, 'depth', '', 'aaaaaaaa')]]) expect(whiteModelProblem([s1], { videos }, STORY_VIDEO, [], [whole('s1')])).toContain('missing: renders/s1/cut-white-aaaaaaaa.mp4')
    expect(whiteModelProblem([s1], input, STORY_VIDEO, [], [whole('s1')])).toBeNull()
  })
  it('makes a scene whole that fits in one clip, and a stretch of one that does not or is being mended', () => {
    const input = { videos: [recordingFile('s1', undefined, 'white', '-0-48', 'aaaaaaaa')] }
    const ask = (s: StagedScene, made: { file: string; from: string[] }[] = [], again?: string): string | null => whiteModelProblem([s], input, STORY_VIDEO, made, [whole('s1')], again)
    expect(ask(scene('s1'))).toContain('Make s1 whole')
    expect(ask(scene('s1', { seconds: 41 }))).toBeNull()
    expect(ask(scene('s1', { mixed: true }))).toBeNull()
    expect(ask(scene('s1'), [clip('s1')], 'The door is too low: raised in the set')).toBeNull()
  })
  it('waits with the second scene until the user has agreed to a clip, and asks what was wrong before a scene is made again', () => {
    const ask = (id: string, agreed: string[], again?: string): string | null => whiteModelProblem([scene(id)], { videos: [whole(id)] }, STORY_VIDEO, [clip('s1')], [whole(id), ...agreed], again)
    expect(ask('s2', [])).toContain('One scene first: s1')
    expect(ask('s2', ['generated/s1.mp4'])).toBeNull()
    expect(ask('s1', [])).toContain('Say in `again`')
    expect(ask('s1', [], 'He turned the wrong way')).toBeNull()
  })
  it('knows which shots of a clip nobody held against the white model', () => {
    const shots = [{ shotId: 'r1', startFrame: 0, endFrame: 48 }, { shotId: 'r2', startFrame: 48, endFrame: 96 }, { shotId: 'r3', startFrame: 96, endFrame: 120 }]
    const all = madeOfStretch(['generated/mei.png', whole('s1')])!
    expect(all).toEqual({ scene: 's1', from: 0, to: Infinity })
    expect(shotsNotHeld(shots, all, [1.9, 4.5], 24)).toEqual(['r2'])
    expect(shotsNotHeld(shots, all, [0, 2, 4], 24)).toEqual([])
    const part = madeOfStretch([recordingFile('s1', undefined, 'white', '-48-96', 'aaaaaaaa')])!
    expect(shotsNotHeld(shots, part, [], 24)).toEqual(['r2'])
    expect(shotsNotHeld(shots, part, [0.5], 24)).toEqual([])
    expect(madeOfStretch(['generated/mei.png'])).toBeNull()
  })
  it('takes the models of the film only', () => {
    expect(modelProblem(STORY_VIDEO)).toBeNull()
    expect(modelProblem('wan-3.0-reference-to-video')).toContain('wan-3.0-reference-to-video is none of them')
    expect(modelProblem('toString')).not.toBeNull()
  })
})
