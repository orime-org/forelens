import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readingSample } from '../../shared/samples/reading.js'
import { seedProject } from '../scene-store.js'
import { loadSettings, saveSettings } from '../settings.js'
import { REAL_WORLD } from '../../shared/world.js'
import { ProjectHost, SCENE_ID } from '../project-host.js'

const userData = (): string => mkdtempSync(join(tmpdir(), 'forelens-host-'))
const film = (): string => {
  const root = join(mkdtempSync(join(tmpdir(), 'forelens-film-')), 'film')
  seedProject(root, readingSample())
  return root
}
const target = { kind: 'cut', sceneId: SCENE_ID } as const
const bytes = new Uint8Array([1, 2, 3])

describe('what the user changes in the window', () => {
  const waiver = { id: 'w1', rule: 'untouched', entityId: 'door', startFrame: 0, endFrame: 10, reason: 'the wind' } as const

  it('keeps a story reason and the world in the project folder', () => {
    const root = film()
    const host = new ProjectHost(userData())
    expect(host.open(root)).toBeNull()
    host.addWaiver(root, SCENE_ID, waiver)
    host.saveWorld(root, { ...REAL_WORLD, gravity: -9.81 })
    host.close()
    const again = new ProjectHost(userData())
    again.open(root)
    expect(again.project().bundle(SCENE_ID)).toMatchObject({ waivers: [{ ...waiver, by: 'user' }], world: { gravity: -9.81 } })
    again.removeWaiver(root, SCENE_ID, 'w1')
    expect(again.project().bundle(SCENE_ID).waivers).toEqual([])
    again.close()
  })

  it('tells the reasons of the user from those an agent wrote into the scene file', () => {
    const root = film()
    const host = new ProjectHost(userData())
    host.open(root)
    host.addWaiver(root, SCENE_ID, waiver)
    const file = join(root, 'scenes', SCENE_ID, 'scene.json')
    const scene = JSON.parse(readFileSync(file, 'utf8')) as { waivers: object[] }
    scene.waivers = [
      { ...waiver, reason: 'a machine' },
      { ...waiver, id: 'w2', by: 'user' },
    ]
    writeFileSync(file, JSON.stringify(scene))
    expect(
      host
        .project()
        .bundle(SCENE_ID)
        .waivers.map((w) => w.by),
    ).toEqual([undefined, undefined])
    host.close()
  })

  it('refuses a change meant for a project that is not open any more, and one that is not valid', () => {
    const root = film()
    const host = new ProjectHost(userData())
    host.open(root)
    const refused = /elsewhere is not the open project/
    expect(() => host.addWaiver('/elsewhere', SCENE_ID, waiver)).toThrow(refused)
    expect(() => host.removeWaiver('/elsewhere', SCENE_ID, 'w1')).toThrow(refused)
    expect(() => host.saveWorld('/elsewhere', REAL_WORLD)).toThrow(refused)
    expect(() => host.saveWorld(root, { ...REAL_WORLD, tolerance: 0 })).toThrow()
    host.close()
  })

  it('starts a new project without a scene, and keeps changes to any scene it is given', () => {
    const root = join(mkdtempSync(join(tmpdir(), 'forelens-new-')), 'film')
    const host = new ProjectHost(userData())
    expect(host.open(root, true)).toBeNull()
    expect(host.project().format()).toMatchObject({ fps: 24, width: 1920, height: 1080 })
    expect(existsSync(join(root, 'scenes'))).toBe(false)
    cpSync(film(), root, { recursive: true, filter: (from) => !/forelens\.db|project\.json/.test(from) })
    renameSync(join(root, 'scenes', SCENE_ID), join(root, 'scenes', 'rooftop'))
    host.addWaiver(root, 'rooftop', waiver)
    expect(host.project().bundle('rooftop').waivers).toEqual([{ ...waiver, by: 'user' }])
    host.close()
  })

  it("refuses a scene that is not one of the project folder's own", () => {
    const root = film()
    const host = new ProjectHost(userData())
    host.open(root)
    for (const sceneId of ['../../other/scenes/reading', 'reading/..', '']) {
      expect(() => host.addWaiver(root, sceneId, waiver), sceneId).toThrow(/not a scene of this project/)
      expect(() => host.applyOperation(root, sceneId, { op: 'go', id: 'x', entityId: 'lin', yawDeg: 10, startFrame: 0 }), sceneId).toThrow(
        /not a scene of this project/,
      )
    }
    host.close()
  })
})

describe('the project host', () => {
  it('starts with no project open when none is remembered, and writes no project of its own', () => {
    const dir = userData()
    const host = new ProjectHost(dir)
    host.start()
    expect(host.state()).toEqual({ root: null, problem: null })
    expect(existsSync(join(dir, 'projects'))).toBe(false)
  })

  it('reopens the remembered project', () => {
    const dir = userData()
    const root = film()
    saveSettings(dir, { ...loadSettings(dir), lastProject: root })
    const host = new ProjectHost(dir)
    host.start()
    expect(host.state()).toEqual({ root, problem: null })
    host.close()
  })

  it('reports a remembered project that is gone', () => {
    const dir = userData()
    saveSettings(dir, { ...loadSettings(dir), lastProject: '/nowhere/film' })
    const host = new ProjectHost(dir)
    host.start()
    expect(host.state()).toEqual({ root: null, problem: { code: 'moved', path: '/nowhere/film' } })
  })

  it('makes a new project only in a folder that holds nothing of the user', () => {
    const host = new ProjectHost(userData())
    const existing = film()
    expect(host.open(existing, true)).toEqual({ code: 'alreadyProject', path: existing })
    const busy = mkdtempSync(join(tmpdir(), 'forelens-busy-'))
    writeFileSync(join(busy, 'notes.txt'), 'mine')
    expect(host.open(busy, true)).toEqual({ code: 'notEmpty', path: busy })
    expect(readdirSync(busy)).toEqual(['notes.txt'])
    const system = mkdtempSync(join(tmpdir(), 'forelens-dsstore-'))
    writeFileSync(join(system, '.DS_Store'), '')
    expect(host.open(system, true)).toBeNull()
    host.close()
  })

  it('says a new project could not be made where a file already has the name', () => {
    const host = new ProjectHost(userData())
    const file = join(mkdtempSync(join(tmpdir(), 'forelens-file-')), 'Rooftop')
    writeFileSync(file, 'mine')
    expect(host.open(file, true)).toMatchObject({ code: 'notCreated', path: file, detail: expect.stringContaining('ENOTDIR') })
    expect(readFileSync(file, 'utf8')).toBe('mine')
  })

  it('opens a project, remembers it, and forgets it when the sample is opened instead', () => {
    const dir = userData()
    const host = new ProjectHost(dir)
    host.start()
    const root = film()
    expect(host.open(root)).toBeNull()
    expect(loadSettings(dir).lastProject).toBe(root)
    host.close()
    expect(host.state().root).toBeNull()
    expect(loadSettings(dir).lastProject).toBeNull()
  })

  it('saves an export into the project the export started in, even after switching projects', () => {
    const host = new ProjectHost(userData())
    host.start()
    const first = film()
    const second = film()
    host.open(first)
    host.open(second)
    const file = host.saveExport(first, target, bytes)
    expect(file.startsWith(join(first, 'exports'))).toBe(true)
    expect(readdirSync(join(first, 'exports'))).toHaveLength(1)
    const withWords = host.saveExport(first, { kind: 'film', title: 'a film' }, bytes, '1\n')
    expect(readFileSync(withWords.replace('.mp4', '.srt'), 'utf8')).toBe('1\n')
    host.close()
  })

  it('refuses to write an export into a folder it never opened', () => {
    const host = new ProjectHost(userData())
    host.start()
    expect(() => host.saveExport(mkdtempSync(join(tmpdir(), 'elsewhere-')), target, bytes)).toThrow()
  })

  it('reopens a folder opened earlier in this run, and no other', () => {
    const host = new ProjectHost(userData())
    const first = film()
    const second = film()
    expect(host.open(first)).toBeNull()
    expect(host.open(second)).toBeNull()
    expect(host.reopen(first)).toBeNull()
    expect(host.state().root).toBe(first)
    expect(() => host.reopen(film())).toThrow()
    host.close()
  })
})
