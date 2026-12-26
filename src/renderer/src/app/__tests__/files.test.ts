import { describe, expect, it, vi } from 'vitest'

vi.mock('../../bridge.js', () => ({ bridge: { pathForFile: (file: File) => `/disk/${file.name}` } }))
const { droppedFiles } = await import('../files.js')

// A drop as Chromium hands it over: one item per thing dropped, a folder readable as a directory entry.
type Entry = {
  name: string
  isFile: boolean
  isDirectory: boolean
  file?: (ok: (f: File) => void, fail?: (e: Error) => void) => void
  createReader?: () => { readEntries: (ok: (e: Entry[]) => void, fail?: (e: Error) => void) => void }
}
const fileEntry = (name: string): Entry => ({
  name,
  isFile: true,
  isDirectory: false,
  file: (ok) => ok(new File(['x'], name, { type: name.endsWith('.png') ? 'image/png' : '' })),
})
const folder = (name: string, children: Entry[]): Entry => {
  let read = false
  return { name, isFile: false, isDirectory: true, createReader: () => ({ readEntries: (ok) => ok(read ? [] : ((read = true), children)) }) }
}
const drop = (...items: { entry: Entry; file: File }[]): DataTransfer =>
  ({ items: items.map(({ entry, file }) => ({ kind: 'file', webkitGetAsEntry: () => entry, getAsFile: () => file })) }) as unknown as DataTransfer

describe('what a drop brings', () => {
  it('takes a folder holding SKILL.md as one skill, with its place on disk', async () => {
    const files = await droppedFiles(drop({ entry: folder('rain-skill', [fileEntry('SKILL.md'), fileEntry('notes.txt')]), file: new File([], 'rain-skill') }))
    expect(files).toEqual([expect.objectContaining({ name: 'rain-skill', kind: 'skill', path: '/disk/rain-skill' })])
  })

  it('brings the files directly inside any other folder', async () => {
    const files = await droppedFiles(drop({ entry: folder('photos', [fileEntry('a.png'), fileEntry('b.png')]), file: new File([], 'photos') }))
    expect(files.map((f) => [f.name, f.kind])).toEqual([
      ['a.png', 'image'],
      ['b.png', 'image'],
    ])
  })

  it('brings a dropped file with its place on disk', async () => {
    const coat = new File(['x'], 'coat.png', { type: 'image/png' })
    const files = await droppedFiles(drop({ entry: fileEntry('coat.png'), file: coat }))
    expect(files).toEqual([expect.objectContaining({ name: 'coat.png', kind: 'image', path: '/disk/coat.png' })])
  })

  it('leaves out the files the system writes into folders', async () => {
    const files = await droppedFiles(
      drop({
        entry: folder('photos', [fileEntry('.DS_Store'), fileEntry('Thumbs.db'), fileEntry('desktop.ini'), fileEntry('a.png')]),
        file: new File([], 'photos'),
      }),
    )
    expect(files.map((f) => f.name)).toEqual(['a.png'])
  })

  it('keeps the rest of a drop when one file in a folder cannot be read', async () => {
    const unreadable: Entry = { name: 'locked.png', isFile: true, isDirectory: false, file: (_ok, fail) => fail!(new Error('permission denied')) }
    const files = await droppedFiles(drop({ entry: folder('photos', [unreadable, fileEntry('a.png')]), file: new File([], 'photos') }))
    expect(files.map((f) => f.name)).toEqual(['a.png'])
  })

  it('keeps the rest of a drop when a folder cannot be listed', async () => {
    const locked: Entry = {
      name: 'locked',
      isFile: false,
      isDirectory: true,
      createReader: () => ({ readEntries: (_ok, fail) => fail!(new Error('permission denied')) }),
    }
    const coat = new File(['x'], 'coat.png', { type: 'image/png' })
    const files = await droppedFiles(drop({ entry: locked, file: new File([], 'locked') }, { entry: fileEntry('coat.png'), file: coat }))
    expect(files.map((f) => f.name)).toEqual(['coat.png'])
  })
})
