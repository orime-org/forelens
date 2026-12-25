import { expect, test } from 'vitest'
import type { Asset } from '../../../../shared/workspace/records.js'
import { createTranslator } from '../../i18n.js'
import { sampleWorkspace } from '../../sample/project.js'
import { libraryCards, scenesOf } from '../library.js'
import { workspaceReducer, type Workspace } from '../workspace.js'

const t = createTranslator('zh-CN')
const made = (id: string, fields: Partial<Asset>): Asset => ({ id, kind: 'reference', owner: null, label: id, url: `forelens-file://project/generated/${id}.png`, media: 'image', source: 'generated', step: 'ready', trial: false, ...fields })
const withAssets = (...assets: Asset[]): Workspace => ({ ...sampleWorkspace(t), assets })

test('a person has one card with every version, the newest first, and the voice a card of its own', () => {
  const lin = sampleWorkspace(t).agents.find((a) => a.boundEntityId === 'lin')!.name
  const cards = libraryCards(withAssets(made('1', { name: lin }), made('2', { name: lin }), made('3', { name: lin, kind: 'sound', media: 'audio' })), t)
  expect(cards.map((c) => [c.kind, c.versions.map((a) => a.id)])).toEqual([['sounds', ['3']], ['characters', ['2', '1']]])
})

test('files that show nobody by name are the pictures and videos of the film, and those of one title are versions', () => {
  const cards = libraryCards(withAssets(made('1', { label: 'Shot 1' }), made('2', { label: 'Shot 1' }), made('3', { label: 'Clip', kind: 'video', media: 'video' }), made('4', { kind: 'upload' }), made('5', { kind: 'upload' })), t)
  expect(cards.map((c) => [c.kind, c.versions.length])).toEqual([['yours', 1], ['yours', 1], ['videos', 1], ['pictures', 2]])
})

test('who still waits for a picture has a card without versions', () => {
  const [card] = libraryCards(withAssets(made('1', { name: 'Kettle', url: null, source: 'needed', step: 'awaiting_confirm' })), t)
  expect(card).toMatchObject({ kind: 'things', title: 'Kettle', versions: [] })
})

test('the scenes of a file are those it was made for, or the one its title names', () => {
  const scenes = (a: Asset): string[] => {
    const ws = withAssets(a)
    return scenesOf(ws, libraryCards(ws, t)[0]!, t)
  }
  expect(scenes(made('1', { label: '第2场 · 镜头 3' }))).toEqual(['reading'])
  expect(scenes(made('1', { label: '第 21 场 · 镜头 3' }))).toEqual([])
  expect(scenes(made('1', { label: '第 2 场', scenes: ['visitor'] }))).toEqual(['visitor'])
  const ws = workspaceReducer(withAssets(), { type: 'addToLibrary', files: [{ url: 'forelens-file://project/generated/a.mp4', title: 'Clip', scenes: ['reading'] }] })
  expect(scenesOf(ws, libraryCards(ws, t)[0]!, t)).toEqual(['reading'])
})
