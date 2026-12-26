import { describe, expect, it } from 'vitest'
import type { IntentOperation } from '../../../../shared/operations.js'
import { Refusal } from '../../../../shared/refusal.js'
import { readingSample } from '../../../../shared/samples/reading.js'
import { visitorSample, VISITOR_SECOND_CUT } from '../../../../shared/samples/film.js'
import { resolveCut } from '../../../../shared/edit-version.js'
import { editTracks, fromSample, toBundle } from '../../../../shared/scene-file.js'
import { REAL_WORLD } from '../../../../shared/world.js'
import { createTranslator } from '../../i18n.js'
import { actionName, paceName, paceText, refusalText, shownPath, speedInUse, worldRefusal, writtenActions } from '../actions.js'
import { blockText } from '../block-text.js'
import { timelineRows } from '../../../../shared/timeline.js'

const b = readingSample()
const zh = createTranslator('zh-CN')
const en = createTranslator('en')

describe('words for actions and refusals', () => {
  it('names a door swinging, a bird flying and a person turning by how each moves', () => {
    const door = b.written.scene.tracks.door!.find((o) => o.id === 'doorSwing')!
    expect(actionName(door, b, zh)).toBe('转动')
    expect(
      actionName(
        b.written.scene.tracks.lin!.find((o) => o.id === 'linTurn')!,
        b,
        zh,
      ),
    ).toBe('转身')
    const bird = { ...b, shapes: { ...b.shapes, lin: { ...b.shapes.lin!, mover: 'bird' as const } } }
    expect(
      actionName(
        b.written.scene.tracks.lin!.find((o) => o.id === 'linWalk')!,
        bird,
        zh,
      ),
    ).toBe('飞过去')
  })

  it("shows a prefab's own pace as written and the built-in ones in the user's language", () => {
    expect(paceName('limp', en)).toBe('limp')
    expect(paceName('brisk', zh)).toBe('快走')
    const own = { ...b, shapes: { ...b.shapes, lin: { ...b.shapes.lin!, paces: { limp: 0.6 } } } }
    expect(
      paceText(
        {
          op: 'go',
          id: 'x',
          entityId: 'lin',
          path: [
            [0, 0, 0],
            [1, 0, 0],
          ],
          pace: 'limp',
          startFrame: 0,
        },
        own,
        en,
      ),
    ).toBe('limp')
  })

  it('says a refused change in the user language, naming shots by place and camera and actions by who does what', () => {
    const { file, prefabs } = fromSample(b)
    const push = b.written.scene.tracks.door!.find((o) => o.id === 'doorSwing')!
    let error: unknown
    try {
      editTracks({ fps: 24, width: 1920, height: 1080, world: REAL_WORLD }, file, prefabs, { set: { ...push, frames: 20 } as IntentOperation })
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(Refusal)
    const text = refusalText(error, b, zh)
    expect(text).toContain('第 4 个镜头（cam-b）')
    expect(text).toContain('第 5 个镜头（cam-f）')
    expect(text).not.toMatch(/s4|s5|shot/)
    expect(refusalText(new Refusal('followed', { action: 'linWalk', actions: 'linSit,linTurn' }, 'x'), b, zh)).toBe(
      'Lin · 坐下, Lin · 转身跟着Lin · 走过去，不能删掉它',
    )
    expect(refusalText(new Error('disk full'), b, zh)).toBeNull()
  })
})

describe('the speed an action moves at when none is written', () => {
  const op = (entity: string, id: string): IntentOperation => b.written.scene.tracks[entity]!.find((o) => o.id === id)!
  it("is its pace's speed in the project's settings, or the turning or swinging speed", () => {
    expect(speedInUse(op('lin', 'linWalk'), b)).toBe(1.35)
    expect(speedInUse(op('mei', 'meiApproach'), b)).toBe(1)
    expect(speedInUse(op('lin', 'linTurn'), b)).toBe(67)
    expect(speedInUse(op('door', 'doorSwing'), b)).toBe(36)
    const slower = {
      ...b,
      world: {
        ...b.world,
        speeds: { ...b.world.speeds, turnSpeed: 40, paces: { ...b.world.speeds.paces, person: { ...b.world.speeds.paces.person, slow: 0.8 } } },
      },
    }
    expect(speedInUse(op('mei', 'meiApproach'), slower)).toBe(0.8)
    expect(speedInUse(op('lin', 'linTurn'), slower)).toBe(40)
  })

  it("is a prefab's own speed where it sets one, and nothing for an action that is not a go", () => {
    const own = { ...b, shapes: { ...b.shapes, lin: { ...b.shapes.lin!, paces: { normal: 1.6 }, turnSpeed: 90 } } }
    expect(speedInUse(op('lin', 'linWalk'), own)).toBe(1.6)
    expect(speedInUse(op('lin', 'linTurn'), own)).toBe(90)
    expect(speedInUse(op('lin', 'linSit'), b)).toBeNull()
  })
})

describe('default speeds checked against the scenes', () => {
  const format = { fps: 24, width: 1920, height: 1080, world: REAL_WORLD }
  const built = fromSample(b)
  const scenes = [{ id: 'reading', title: '第 1 场', files: { scene: built.file, prefabs: built.prefabs } }]

  it('names the scene and says why in the user language when a scene cannot be worked out', () => {
    const slowDoor = { ...REAL_WORLD, speeds: { ...REAL_WORLD.speeds, swingSpeed: 0.02 } }
    expect(worldRefusal(format, scenes, slowDoor, zh)).toBe('第 1 场按这些设置算不出来：Door · 转动会超过一小时')
  })

  it('blames the settings, not only the speeds, when a lower acceleration limit is what does not fit', () => {
    const fixedLength = { ...built.file, lengthFrames: toBundle(format, built.file, built.prefabs).scene.lengthFrames }
    const text = worldRefusal(format, [{ title: 'Scene 1', files: { scene: fixedLength, prefabs: built.prefabs } }], { ...REAL_WORLD, maxAcceleration: 1 }, en)
    expect(text).toBe("Scene 1 can't be worked out with these settings: The actions would run past the end of the scene")
  })

  it('says nothing when every scene can be worked out', () => {
    expect(worldRefusal(format, scenes, { ...REAL_WORLD, speeds: { ...REAL_WORLD.speeds, swingSpeed: 50 } }, zh)).toBeNull()
  })
})

describe('refusals about shots and sounds', () => {
  it('names shots of another edit version by that version, its places and its cameras', () => {
    let error: unknown
    try {
      resolveCut(
        {
          id: 'cut-2',
          shots: [
            { shotId: 'x1', startFrame: 0, cameraId: 'cam-f' },
            { shotId: 'x2', startFrame: 0, cameraId: 'cam-a' },
          ],
        },
        {},
        100,
      )
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(Refusal)
    const v = visitorSample()
    const versions = [
      {
        id: 'cut-2',
        shots: [
          { shotId: 'x1', startFrame: 0, cameraId: 'cam-f' },
          { shotId: 'x2', startFrame: 0, cameraId: 'cam-a' },
        ],
      },
      VISITOR_SECOND_CUT,
    ]
    expect(refusalText(error, v, zh, versions)).toBe('剪辑 cut-2：第 2 个镜头（cam-a）和第 1 个镜头（cam-f）会落在同一帧')
    expect(refusalText(new Refusal('shotsTogether', { shot: 'v2', other: 'v1', version: v.written.cut.id }, 'x'), v, zh, versions)).not.toContain('剪辑')
  })

  it('says a sound or a shot whose start is missing without failing', () => {
    expect(refusalText(new Refusal('startsOnMissing', { sound: 'door-creak', on: 'meiTurn' }, 'x'), b, zh)).toBe('声音 door-creak跟着的动作不在这场戏里')
    const first = b.written.cut.shots[0]!
    expect(refusalText(new Refusal('oneStart', { shot: first.shotId }, 'x'), b, zh)).toBe(`第 1 个镜头（${first.cameraId}）要有且只有一个开始时间`)
  })
})

describe('what a block on a row says', () => {
  it('names a moving block by how its mover moves, as the inspector does, and a clip in the user language', () => {
    const rows = timelineRows(b.scene, b.cut)
    const blocks = (id: string) => rows.find((r) => 'entityId' in r && r.entityId === id)!.blocks
    const door = blocks('door').find((x) => 'opId' in x && x.opId === 'doorSwing')!
    expect(blockText(door, b, zh, writtenActions(b))).toBe('转动')
    const turn = blocks('lin').find((x) => 'opId' in x && x.opId === 'linTurn')!
    expect(blockText(turn, b, zh, writtenActions(b))).toBe('转身')
    const walk = blocks('lin').filter((x) => 'opId' in x && x.opId === 'linWalk')
    expect(walk.map((x) => blockText(x, b, zh, writtenActions(b))).every((x) => ['走', '跑'].includes(x))).toBe(true)
  })
})

describe('the path drawn for dragging', () => {
  it('starts where the walk starts, whatever its first written point says', () => {
    const walk = b.written.scene.tracks.lin!.find((o) => o.id === 'linWalk')! as Extract<IntentOperation, { op: 'go' }>
    const start = (b.scene.tracks.lin!.find((o) => o.op === 'move' && o.id === 'linWalk') as { keys: { position: number[] }[] }).keys[0]!.position
    expect(shownPath(b, { ...walk, path: [[9, 0, 9], ...walk.path!.slice(1)] })).toEqual([start, ...walk.path!.slice(1)])
    expect(
      shownPath(
        b,
        b.written.scene.tracks.lin!.find((o) => o.id === 'linTurn')!,
      ),
    ).toBeNull()
  })
})
