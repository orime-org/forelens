import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { readingSample } from '../../shared/samples/reading.js'
import { decodeWav } from '../../shared/sound.js'
import type { IntentOperation, Operation } from '../../shared/operations.js'
import type { Waiver } from '../../shared/physics.js'
import { REAL_WORLD } from '../../shared/world.js'
import { addScene, openSceneProject, placeNotes, seedProject } from '../scene-store.js'

const root = (): string => join(mkdtempSync(join(tmpdir(), 'forelens-scene-')), 'reading')

describe('scene project on disk', () => {
  it('writes the project folder and reads back the same scene', () => {
    const dir = root()
    seedProject(dir, readingSample())
    for (const f of ['project.json', 'forelens.db', 'scenes/reading/scene.json', 'world/prefabs/lin.json', 'world/prefabs/letter.json']) {
      expect(existsSync(join(dir, f)), f).toBe(true)
    }
    const p = openSceneProject(dir)
    const { audioFiles: _audio, ...expected } = readingSample()
    expect(p.bundle('reading')).toEqual(expected)
    p.close()
  })

  it('shows one place in every scene played there, and keeps what a scene changes to that scene', () => {
    const dir = root()
    seedProject(dir, readingSample())
    const shop = { id: 'set-shop', name: 'Shop' }
    addScene(dir, 'one', shop)
    addScene(dir, 'two', shop)
    const json = (file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8'))
    const save = (file: string, value: unknown): void => writeFileSync(join(dir, file), JSON.stringify(value))
    const place = 'world/places/set-shop.json'
    const room = { min: [-2, 0, -2], max: [2, 3, 2], openings: [] }
    const chair = (x: number) => ({ transforms: { chair: { position: [x, 0, 0], yawDeg: 0 } }, propStates: {}, attachments: {} })
    save(place, { ...json(place), entities: { chair: { prefab: 'chair', name: 'Chair' } }, startState: chair(1), room })
    const p = openSceneProject(dir)
    const at = (scene: string): number => p.bundle(scene).scene.startState.transforms['chair']!.position[0]
    expect([at('one'), at('two')]).toEqual([1, 1])
    expect(p.bundle('two').room).toMatchObject({ min: room.min, max: room.max })

    // Moved in the place: moved in both. Moved in one scene: only there.
    save(place, { ...json(place), startState: chair(1.5) })
    save('scenes/two/scene.json', { ...json('scenes/two/scene.json'), startState: chair(0) })
    expect([at('one'), at('two')]).toEqual([1.5, 0])

    // An action on the place's chair is written into the scene, and the place's things are not.
    p.createTask({ id: 't', source: 'user', assignedBy: 'user', agentId: 'user', content: 'pull it out' })
    p.applyOperation('one', 't', {
      op: 'move',
      entityId: 'chair',
      keys: [
        { frame: 0, position: [1.5, 0, 0], yawDeg: 0 },
        { frame: 10, position: [1.7, 0, 0], yawDeg: 0 },
      ],
    })
    expect(json('scenes/one/scene.json')).toMatchObject({ place: 'set-shop', entities: {} })
    expect(json('scenes/one/scene.json')).not.toHaveProperty('room')
    p.close()

    const scenes = [
      { id: 'one', title: 'One', place: 'Shop' },
      { id: 'two', title: 'Two', place: 'Shop' },
      { id: 'reading', title: 'Reading', place: 'Shop' },
    ]
    expect(placeNotes(dir, 'two', scenes)).toMatch(
      /shared with "One" \(one\)[^]*this scene alone: chair\.[^]*built more than once: "Reading" \(reading\) is played there too/,
    )
    expect(
      placeNotes(
        dir,
        'reading',
        scenes.map((s) => ({ ...s, place: s.id === 'reading' ? 'Street' : s.place })),
      ),
    ).toBe('')
    // Added again, a scene and its place stay as they are.
    addScene(dir, 'two', shop)
    expect(json('scenes/two/scene.json').startState.transforms.chair.position[0]).toBe(0)
  })

  it('keeps the wheel lines of a scene in the ground for the scenes after it in that place, until one is covered', () => {
    const dir = root()
    seedProject(dir, readingSample())
    const street = { id: 'set-street', name: 'Street' }
    for (const id of ['one', 'two', 'three', 'four']) addScene(dir, id, street)
    const json = (file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8'))
    const save = (file: string, value: unknown): void => writeFileSync(join(dir, file), JSON.stringify(value))
    const file = (id: string): string => `scenes/${id}/scene.json`
    save('world/places/set-street.json', { ...json('world/places/set-street.json'), soft: [{ of: 'snow', from: [-9, -9], to: [9, 9] }] })
    mkdirSync(join(dir, '.forelens'), { recursive: true })
    save('.forelens/records.json', { scenes: ['one', 'two', 'three', 'four'].map((id) => ({ id })) })
    save('world/prefabs/bike.json', { ...json('world/prefabs/chair.json'), look: 'bicycle' })
    save(file('one'), {
      ...json(file('one')),
      entities: { bike: { prefab: 'bike', name: 'Old bike' } },
      startState: { transforms: { bike: { position: [0, 0, 0], yawDeg: 0 } }, propStates: {}, attachments: {} },
      tracks: {
        bike: [
          {
            op: 'move',
            entityId: 'bike',
            keys: [
              { frame: 0, position: [0, 0, 0], yawDeg: 0 },
              { frame: 40, position: [0, 0, 3], yawDeg: 0 },
            ],
          },
        ],
      },
    })
    save(file('three'), { ...json(file('three')), marksBefore: false })
    const p = openSceneProject(dir)
    expect(p.bundle('one').before).toBeUndefined()
    expect(p.bundle('two').before!.length).toBeGreaterThan(20)
    expect(p.bundle('two').before![0]).toMatchObject({ frame: 0, by: 'Old bike', of: 'snow' })
    // Fresh snow fell before the third.
    expect(p.bundle('three').before).toBeUndefined()
    expect(p.bundle('four').before).toBeUndefined()
    p.close()
  })

  it('keeps an applied operation and its change record after reopening', () => {
    const dir = root()
    seedProject(dir, readingSample())
    const p = openSceneProject(dir)
    p.createTask({ id: 'task-1', source: 'user', assignedBy: 'user', agentId: 'lin', content: 'turn toward the window' })
    p.applyOperation('reading', 'task-1', {
      op: 'change_state',
      entityId: 'letter',
      state: 'folded',
      startFrame: 190,
      endFrame: 200,
      actor: 'lin',
      hands: ['hand_l'],
    })
    p.close()
    const again = openSceneProject(dir)
    expect(again.bundle('reading').scene.tracks.letter?.at(-1)).toEqual({
      op: 'change_state',
      entityId: 'letter',
      state: 'folded',
      startFrame: 190,
      endFrame: 200,
      actor: 'lin',
      hands: ['hand_l'],
    })
    const db = new DatabaseSync(join(dir, 'forelens.db'))
    const rows = db.prepare('select task_id, target, field_path, before_value, after_value from task_changes').all() as Record<string, string>[]
    db.close()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ task_id: 'task-1', target: 'scenes/reading/scene.json', field_path: 'tracks.letter' })
    expect(JSON.parse(rows[0]!.after_value!)).toHaveLength(JSON.parse(rows[0]!.before_value!).length + 1)
    again.close()
  })

  it('rejects an invalid operation and leaves the scene and the records untouched', () => {
    const dir = root()
    seedProject(dir, readingSample())
    const before = readFileSync(join(dir, 'scenes/reading/scene.json'), 'utf8')
    const p = openSceneProject(dir)
    p.createTask({ id: 'task-1', source: 'user', assignedBy: 'user', agentId: 'letter', content: 'burn it' })
    expect(() => p.applyOperation('reading', 'task-1', { op: 'change_state', entityId: 'letter', state: 'burnt', startFrame: 10, endFrame: 10 })).toThrow(
      /letter has no state burnt/,
    )
    p.close()
    expect(readFileSync(join(dir, 'scenes/reading/scene.json'), 'utf8')).toBe(before)
    const db = new DatabaseSync(join(dir, 'forelens.db'))
    expect((db.prepare('select count(*) as n from task_changes').get() as { n: number }).n).toBe(0)
    db.close()
  })

  it('refuses a damaged scene file and says where', () => {
    const dir = root()
    seedProject(dir, readingSample())
    const file = join(dir, 'scenes/reading/scene.json')
    const scene = JSON.parse(readFileSync(file, 'utf8')) as { lengthFrames: unknown }
    scene.lengthFrames = -5
    writeFileSync(file, JSON.stringify(scene))
    const p = openSceneProject(dir)
    expect(() => p.bundle('reading')).toThrow(/lengthFrames/)
    p.close()
  })

  it('refuses a final cut that is not one of the edit versions', () => {
    const dir = root()
    seedProject(dir, readingSample())
    const file = join(dir, 'scenes/reading/scene.json')
    const scene = JSON.parse(readFileSync(file, 'utf8')) as { finalCutId: string }
    scene.finalCutId = 'cut-9'
    writeFileSync(file, JSON.stringify(scene))
    const p = openSceneProject(dir)
    expect(() => p.bundle('reading')).toThrow(/finalCutId cut-9/)
    p.close()
  })
  it('refuses an entity without a name', () => {
    const dir = root()
    seedProject(dir, readingSample())
    const file = join(dir, 'scenes/reading/scene.json')
    const scene = JSON.parse(readFileSync(file, 'utf8')) as { entities: Record<string, { name?: string }> }
    delete scene.entities.lin!.name
    writeFileSync(file, JSON.stringify(scene))
    const p = openSceneProject(dir)
    expect(() => p.bundle('reading')).toThrow(/entities\.lin\.name/)
    p.close()
  })
  it('writes the sample sounds and reads them back by file name', () => {
    const dir = root()
    seedProject(dir, readingSample())
    const p = openSceneProject(dir)
    for (const s of p.bundle('reading').sounds) {
      expect(decodeWav(p.audio(s.file!)).channel.length).toBeGreaterThan(0)
    }
    expect(() => p.audio('../project.json')).toThrow(/unsafe/)
    p.close()
  })

  it('refuses a sound that names an unsafe file or a duplicate id', () => {
    const dir = root()
    seedProject(dir, readingSample())
    const file = join(dir, 'scenes/reading/scene.json')
    const scene = JSON.parse(readFileSync(file, 'utf8')) as { sounds: { id: string; file: string }[] }
    scene.sounds[0]!.file = '../x.wav'
    writeFileSync(file, JSON.stringify(scene))
    const p = openSceneProject(dir)
    expect(() => p.bundle('reading')).toThrow(/sounds\[0\]\.file/)
    scene.sounds[0]!.file = 'music.wav'
    scene.sounds[1]!.id = scene.sounds[0]!.id
    writeFileSync(file, JSON.stringify(scene))
    expect(() => p.bundle('reading')).toThrow(/duplicate sound id/)
    p.close()
  })

  it('indexes every sound file it writes in the asset table', () => {
    const dir = root()
    seedProject(dir, readingSample())
    const db = new DatabaseSync(join(dir, 'forelens.db'))
    const rows = db.prepare('select path, hash, size, duration_ms, source from assets order by path').all() as {
      path: string
      hash: string
      size: number
      duration_ms: number
      source: string
    }[]
    db.close()
    const sounds = readingSample()
      .sounds.map((s) => `audio/${s.file}`)
      .sort()
    expect(rows.map((r) => r.path)).toEqual(sounds)
    for (const r of rows) {
      const bytes = readFileSync(join(dir, r.path))
      expect(r.size).toBe(bytes.length)
      expect(r.hash).toBe(createHash('sha256').update(bytes).digest('hex'))
      expect(r.source).toBe('sample')
    }
    expect(rows.find((r) => r.path === 'audio/room-tone.wav')!.duration_ms).toBe(12000)
  })

  it('reopens a scene after a prop is carried, put down and then held what carried it', () => {
    const dir = root()
    seedProject(dir, readingSample())
    const p = openSceneProject(dir)
    p.createTask({ id: 't', source: 'user', assignedBy: 'user', agentId: 'lin', content: 'carry the chair, put it down, sit' })
    p.applyOperation('reading', 't', { op: 'attach', entityId: 'chair', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 0 })
    p.applyOperation('reading', 't', { op: 'attach', entityId: 'chair', to: { entityId: 'table', point: 'top' }, startFrame: 40 })
    p.applyOperation('reading', 't', { op: 'attach', entityId: 'lin', to: { entityId: 'chair', point: 'seat' }, startFrame: 60 })
    p.close()
    const again = openSceneProject(dir)
    expect(again.bundle('reading').scene.tracks.lin!.some((o) => o.op === 'attach')).toBe(true)
    again.close()
  })

  it('records exactly the track it writes', () => {
    const dir = root()
    seedProject(dir, readingSample())
    const path = join(dir, 'scenes/reading/scene.json')
    const before = JSON.parse(readFileSync(path, 'utf8')) as { tracks: Record<string, unknown[]> }
    before.tracks.lin = [...before.tracks.lin!].reverse()
    writeFileSync(path, JSON.stringify(before))
    const p = openSceneProject(dir)
    p.createTask({ id: 't', source: 'user', assignedBy: 'user', agentId: 'letter', content: 'fold it' })
    p.applyOperation('reading', 't', {
      op: 'change_state',
      entityId: 'letter',
      state: 'folded',
      startFrame: 190,
      endFrame: 200,
      actor: 'lin',
      hands: ['hand_l'],
    })
    p.close()
    const after = JSON.parse(readFileSync(path, 'utf8')) as { tracks: Record<string, unknown> }
    const others = (tracks: Record<string, unknown>): [string, unknown][] => Object.entries(tracks).filter(([id]) => id !== 'letter')
    expect(others(after.tracks)).toEqual(others(before.tracks))
  })

  it('refuses to seed a film the reader would refuse, and writes no scene', () => {
    const dir = root()
    const sample = readingSample()
    sample.cameras = [...sample.cameras, { ...sample.cameras[0]!, id: 'cam a' }]
    expect(() => seedProject(dir, sample)).toThrow()
    expect(existsSync(dir)).toBe(false)
  })

  it('refuses a sound file that is not a WAV before anything is written', () => {
    const dir = root()
    const sample = readingSample()
    sample.audioFiles = { ...sample.audioFiles, 'broken.wav': new Uint8Array([1, 2, 3]) }
    expect(() => seedProject(dir, sample)).toThrow()
    expect(existsSync(dir)).toBe(false)
  })

  it('leaves the folder as it found it when writing fails partway', () => {
    const dir = root()
    mkdirSync(dir)
    // A file where the audio folder goes makes the write fail after the project and scene are written.
    writeFileSync(join(dir, 'audio'), 'not a folder')
    expect(() => seedProject(dir, readingSample())).toThrow()
    expect(readdirSync(dir)).toEqual(['audio'])
  })

  it('names the file whose JSON cannot be parsed', () => {
    const dir = root()
    seedProject(dir, readingSample())
    const file = join(dir, 'scenes/reading/scene.json')
    writeFileSync(file, readFileSync(file, 'utf8').replace('{', '{,'))
    const p = openSceneProject(dir)
    expect(() => p.bundle('reading')).toThrow(/scenes\/reading\/scene\.json is not valid JSON/)
    p.close()
  })
})

describe('what an agent gets back from a change', () => {
  const open = (dir: string) => {
    seedProject(dir, readingSample())
    const p = openSceneProject(dir)
    p.createTask({ id: 't', source: 'user', assignedBy: 'user', agentId: 'door', content: 'shut the door' })
    return p
  }
  // The door swings shut by itself at the end of the scene.
  const shut: Operation = {
    op: 'move',
    entityId: 'door',
    keys: [
      { frame: 200, position: [-1.95, 0, -0.75], yawDeg: -90 },
      { frame: 224, position: [-1.5, 0, -1.2], yawDeg: 0 },
    ],
  }
  const wind: Waiver = { id: 'w1', rule: 'untouched', entityId: 'door', startFrame: 200, endFrame: 224, reason: 'the wind blows the door shut' }

  it('lists every problem in the scene with what was found and how to fix it', () => {
    const p = open(root())
    const { bundle, problems, staleWaivers } = p.applyOperation('reading', 't', shut)
    expect(bundle.scene.tracks.door!.at(-1)).toEqual(shut)
    expect(problems).toEqual([
      expect.objectContaining({
        rule: 'untouched',
        entityId: 'door',
        startFrame: 200,
        endFrame: 224,
        message: expect.stringMatching(/^Door: Turns with nobody touching it\. /),
        fix: expect.stringMatching(/push or pull it/),
      }),
    ])
    expect(staleWaivers).toEqual([])
    expect(p.check('reading').problems).toEqual(problems)
    p.close()
  })

  it('keeps a problem with a story reason, hands the reason on, and records both changes', () => {
    const dir = root()
    const p = open(dir)
    p.applyOperation('reading', 't', shut)
    const added = p.addWaiver('reading', 't', wind)
    expect(added.problems).toEqual([expect.objectContaining({ entityId: 'door', waiver: wind })])
    expect(added.bundle.waivers).toEqual([wind])
    p.close()
    const again = openSceneProject(dir)
    expect(again.bundle('reading').waivers).toEqual([{ ...wind, by: 'user' }])
    expect(again.removeWaiver('reading', 't', 'w1').problems[0]!.waiver).toBeUndefined()
    expect(again.bundle('reading').waivers).toEqual([])
    again.close()
    const db = new DatabaseSync(join(dir, 'forelens.db'))
    const rows = db.prepare("select before_value, after_value from task_changes where field_path = 'waivers' order by id").all() as {
      before_value: string
      after_value: string
    }[]
    db.close()
    expect(rows.map((r) => [JSON.parse(r.before_value), JSON.parse(r.after_value)])).toEqual([
      [[], [wind]],
      [[wind], []],
    ])
  })

  it('refuses a reason with no words, for something not in the scene, or with an id already used, and one that is not there to remove', () => {
    const p = open(root())
    expect(() => p.addWaiver('reading', 't', { ...wind, reason: ' ' })).toThrow()
    expect(() => p.addWaiver('reading', 't', { ...wind, entityId: 'ghost' })).toThrow(/ghost is not in this scene/)
    p.addWaiver('reading', 't', wind)
    expect(() => p.addWaiver('reading', 't', wind)).toThrow(/w1 is already used/)
    expect(() => p.removeWaiver('reading', 't', 'w9')).toThrow(/no story reason w9/)
    p.close()
  })

  it('refuses default speeds a scene cannot be worked out with, and keeps the world it had', () => {
    const dir = root()
    const p = open(dir)
    const slowDoor = { ...REAL_WORLD, speeds: { ...REAL_WORLD.speeds, swingSpeed: 0.02 } }
    expect(() => p.saveWorld(slowDoor)).toThrow(/more than an hour/)
    p.close()
    const again = openSceneProject(dir)
    expect(again.bundle('reading').world).toEqual(REAL_WORLD)
    again.close()
  })

  it('saves the world of the project and checks by it from then on', () => {
    const dir = root()
    const p = open(dir)
    p.saveWorld({ ...REAL_WORLD, maxSpeed: 0.8 })
    expect(p.check('reading').problems.map((x) => x.detail)).toContain('tooFast')
    p.close()
    const again = openSceneProject(dir)
    expect(again.bundle('reading').world.maxSpeed).toBe(0.8)
    again.close()
  })
})

describe.skipIf(process.platform === 'win32')('when a file of the project cannot be written', () => {
  const opened = () => {
    const dir = root()
    seedProject(dir, readingSample())
    return { dir, p: openSceneProject(dir) }
  }
  const locked = (folder: string, run: () => void): void => {
    chmodSync(folder, 0o555)
    try {
      expect(run).toThrow(/EACCES/)
    } finally {
      chmodSync(folder, 0o755)
    }
  }

  it('keeps the world the file has', () => {
    const { dir, p } = opened()
    locked(dir, () => p.saveWorld({ ...REAL_WORLD, gravity: 0 }))
    expect(p.bundle('reading').world).toEqual(REAL_WORLD)
    p.close()
  })

  it('records neither the change nor the task made for it, and takes the next change', () => {
    const { dir, p } = opened()
    const waiver: Waiver = { id: 'w1', rule: 'untouched', entityId: 'door', startFrame: 0, endFrame: 1, reason: 'the wind' }
    const task = { id: 't1', source: 'user', assignedBy: 'user', agentId: 'user', content: 'the wind' }
    locked(join(dir, 'scenes/reading'), () => p.addWaiver('reading', task, waiver))
    p.addWaiver('reading', task, waiver)
    p.close()
    const db = new DatabaseSync(join(dir, 'forelens.db'))
    expect(
      db
        .prepare('select id, status from tasks')
        .all()
        .map((r) => ({ ...r })),
    ).toEqual([{ id: 't1', status: 'done' }])
    expect((db.prepare('select count(*) as n from task_changes').get() as { n: number }).n).toBe(1)
    db.close()
  })
})

describe('a scene written with speeds and actions that follow others', () => {
  const seeded = (): { dir: string; p: ReturnType<typeof openSceneProject> } => {
    const dir = root()
    seedProject(dir, readingSample())
    const p = openSceneProject(dir)
    p.createTask({ id: 't', source: 'user', assignedBy: 'user', agentId: 'tao', content: 'walk' })
    return { dir, p }
  }
  const stored = (dir: string): { tracks: Record<string, { op: string; id?: string }[]> } =>
    JSON.parse(readFileSync(join(dir, 'scenes/reading/scene.json'), 'utf8'))
  const walk: Extract<IntentOperation, { op: 'go' }> = {
    op: 'go',
    id: 'linCross',
    entityId: 'lin',
    path: [
      [1, 0, 0.75],
      [2.5, 0, 0.75],
    ],
    pace: 'slow',
    startFrame: 140,
  }

  it('stores the walk as written and works its frames out on every read', () => {
    const { dir, p } = seeded()
    const { bundle } = p.applyOperation('reading', 't', walk)
    expect(stored(dir).tracks.lin!.find((o) => o.id === 'linCross')).toMatchObject({ op: 'go', id: 'linCross' })
    expect(bundle.spans.linCross!.startFrame).toBe(140)
    expect(bundle.scene.tracks.lin!.some((o) => o.op === 'move' && o.keys[0]!.frame === 140)).toBe(true)
    p.close()
  })

  it('replaces an action written again under its id and removes one by id, recording both', () => {
    const { dir, p } = seeded()
    p.applyOperation('reading', 't', walk)
    const brisk = p.applyOperation('reading', 't', { ...walk, pace: 'brisk' })
    expect(stored(dir).tracks.lin!.filter((o) => o.id === 'linCross')).toHaveLength(1)
    expect(brisk.bundle.spans.linCross!.endFrame).toBeLessThan(p.applyOperation('reading', 't', walk).bundle.spans.linCross!.endFrame)
    p.removeOperation('reading', 't', 'linCross')
    expect(stored(dir).tracks.lin!.some((o) => o.id === 'linCross')).toBe(false)
    const db = new DatabaseSync(join(dir, 'forelens.db'))
    expect((db.prepare('select count(*) as n from task_changes').get() as { n: number }).n).toBe(4)
    db.close()
    p.close()
  })

  it('moves a cut point, a sound and a story reason with the action they name', () => {
    const { dir, p } = seeded()
    p.close()
    const file = JSON.parse(readFileSync(join(dir, 'scenes/reading/scene.json'), 'utf8'))
    file.lengthFrames = undefined
    file.tracks.lin.push({ ...walk, startFrame: undefined, after: { id: 'linRead' } })
    const read = file.tracks.lin.find((o: { clip?: string }) => o.clip === 'read')
    read.id = 'linRead'
    file.editVersions[0].shots.push({ shotId: 'cross', cameraId: 'cam-a', with: { id: 'linCross' } })
    file.sounds.push({ id: 'steps', track: 'sfx', file: 'letter-rustle.wav', after: { id: 'linCross', delayFrames: 2 } })
    file.waivers.push({ id: 'w', rule: 'speed', entityId: 'lin', opId: 'linCross', startFrame: 0, endFrame: 1, reason: 'she hurries' })
    writeFileSync(join(dir, 'scenes/reading/scene.json'), JSON.stringify(file))
    const again = openSceneProject(dir)
    const b = again.bundle('reading')
    const span = b.spans.linCross!
    expect(span.startFrame).toBe(b.spans.linRead!.endFrame)
    expect(b.scene.lengthFrames).toBe(span.endFrame)
    expect(b.cut.shots.at(-1)).toEqual({ shotId: 'cross', cameraId: 'cam-a', startFrame: span.startFrame })
    expect(b.sounds.find((s) => s.id === 'steps')!.startFrame).toBe(span.endFrame + 2)
    expect(b.waivers.find((w) => w.id === 'w')).toMatchObject({ startFrame: span.startFrame, endFrame: span.endFrame })
    again.close()
  })

  it('refuses a change that puts a cut point on the frame of another', () => {
    const { dir, p } = seeded()
    p.close()
    const file = JSON.parse(readFileSync(join(dir, 'scenes/reading/scene.json'), 'utf8'))
    file.tracks.lin.push({ ...walk, startFrame: 172 })
    file.editVersions[0].shots.push({ shotId: 'cross', cameraId: 'cam-a', with: { id: 'linCross' } })
    writeFileSync(join(dir, 'scenes/reading/scene.json'), JSON.stringify(file))
    expect(() => openSceneProject(dir).bundle('reading')).toThrow(/shots (s3 and cross|cross and s3) start on the same frame/)
  })
})

describe('fourth review: writing actions from the main process', () => {
  const seeded = (sample = readingSample()): { dir: string; p: ReturnType<typeof openSceneProject> } => {
    const dir = root()
    seedProject(dir, sample)
    return { dir, p: openSceneProject(dir) }
  }
  const records = (dir: string): number => {
    const db = new DatabaseSync(join(dir, 'forelens.db'))
    const n = (db.prepare('select count(*) as n from task_changes').get() as { n: number }).n
    db.close()
    return n
  }
  const byUser = (id: string) => ({ id, source: 'user', assignedBy: 'user', agentId: 'user', content: 'change' })

  it('moves an action written again under its id to the one it is now for, as the window does', () => {
    const { p } = seeded()
    const { bundle } = p.applyOperation('reading', byUser('t1'), { op: 'go', id: 'meiTurn', entityId: 'lin', yawDeg: 200, after: { id: 'linRead' } })
    expect(Object.keys(bundle.written.scene.tracks).filter((e) => bundle.written.scene.tracks[e]!.some((o) => o.id === 'meiTurn'))).toEqual(['lin'])
    p.close()
  })

  it('writes and records nothing for a change that changes nothing', () => {
    const { dir, p } = seeded()
    const before = readFileSync(join(dir, 'scenes/reading/scene.json'), 'utf8')
    const walk = p.bundle('reading').written.scene.tracks.lin!.find((o) => o.id === 'linWalk')!
    p.applyOperation('reading', byUser('t2'), walk)
    expect(records(dir)).toBe(0)
    expect(readFileSync(join(dir, 'scenes/reading/scene.json'), 'utf8')).toBe(before)
    p.close()
  })

  it('lists a story reason for an action that is gone as no longer needed, and never lets it keep another problem', () => {
    const { p } = seeded()
    p.applyOperation('reading', byUser('t3'), {
      op: 'go',
      id: 'dash',
      entityId: 'mei',
      path: [
        [0.2, 0, -0.6],
        [0.2, 0, 2],
      ],
      frames: 3,
      after: { id: 'meiEnter' },
    })
    const problem = p.check('reading').problems.find((x) => x.entityId === 'mei')!
    p.addWaiver('reading', byUser('t4'), {
      id: 'w',
      rule: problem.rule,
      entityId: 'mei',
      opId: 'dash',
      startFrame: problem.startFrame,
      endFrame: problem.endFrame,
      reason: 'she runs',
    })
    p.removeOperation('reading', byUser('t5'), 'dash')
    p.applyOperation('reading', byUser('t6'), {
      op: 'go',
      id: 'dash2',
      entityId: 'mei',
      path: [
        [0.2, 0, -0.6],
        [0.2, 0, 2],
      ],
      frames: 3,
      after: { id: 'meiEnter' },
    })
    const after = p.check('reading')
    expect(after.problems.find((x) => x.entityId === 'mei' && x.rule === problem.rule)?.waiver).toBeUndefined()
    expect(after.staleWaivers.map((w) => w.id)).toEqual(['w'])
    p.close()
  })

  it('refuses to remove an action a shot of another edit version starts on, and says which shot', () => {
    const sample = readingSample()
    const { dir } = seeded(sample)
    const path = join(dir, 'scenes/reading/scene.json')
    const file = JSON.parse(readFileSync(path, 'utf8'))
    file.editVersions.push({
      id: 'cut-2',
      shots: [
        { shotId: 'x1', startFrame: 0, cameraId: 'cam-a' },
        { shotId: 'x2', cameraId: 'cam-b', after: { id: 'linTurn' } },
      ],
    })
    writeFileSync(path, JSON.stringify(file))
    const p = openSceneProject(dir)
    expect(() => p.removeOperation('reading', byUser('t7'), 'linTurn')).toThrow(/x2/)
    p.close()
  })

  it('keeps the room a scene was opened with when it writes a file that had none', () => {
    const { dir } = seeded()
    const path = join(dir, 'scenes/reading/scene.json')
    const file = JSON.parse(readFileSync(path, 'utf8'))
    delete file.room
    writeFileSync(path, JSON.stringify(file))
    const p = openSceneProject(dir)
    const room = p.bundle('reading').room
    const walk = p.bundle('reading').written.scene.tracks.lin!.find((o) => o.id === 'linWalk')! as Extract<IntentOperation, { op: 'go' }>
    p.applyOperation('reading', byUser('t8'), { ...walk, path: [walk.path![0]!, [4, 0, 3], walk.path!.at(-1)!] })
    expect(JSON.parse(readFileSync(path, 'utf8')).room).toEqual(room)
    p.close()
  })
})
