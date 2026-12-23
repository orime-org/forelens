import { describe, expect, it } from 'vitest'
import { fileOf, pictureProblem, readLibrary, seenIn, type Library } from '../workspace/pictures.js'

const url = (file: string): string => `forelens-file://project/${file.split('/').map(encodeURIComponent).join('/')}`
const picture = (name: string, file: string, step: 'ready' | 'verifying'): Library['assets'][number] => ({ id: file, kind: name === 'Office' ? 'location' : 'reference', owner: null, label: name, name, url: url(file), media: 'image', source: 'generated', step, trial: false })
const library = (...assets: Library['assets']): Library => ({
  scenes: [{ id: 's1', title: 'One', set: { name: 'Office' } }],
  script: { sections: [{ id: 'x', sceneId: 's1', heading: 'INT. OFFICE', blocks: [{ id: 'b', type: 'character', text: '林 (V.O.)' }] }] } as unknown as Library['script'],
  assets,
  agents: [{ boundEntityId: '林' }, { boundEntityId: 'Mei' }, {}],
})

describe('the pictures a video is made from', () => {
  it('counts who speaks, who stands in the set and the place', () => {
    expect(seenIn(library(), 's1', ['Mei', 'Passer-by'])).toEqual(['林', 'Mei', 'Office'])
  })
  it('turns a video down until every picture is there, agreed and in the input', () => {
    const seen = ['林', 'Office']
    expect(pictureProblem(library(), seen, {})).toContain('no picture of: 林, Office')
    const waiting = library(picture('林', 'generated/林 1.png', 'verifying'), picture('Office', 'generated/o1.png', 'ready'))
    expect(pictureProblem(waiting, seen, {})).toContain('not agreed yet to the picture of: 林 (generated/林 1.png)')
    const agreed = library(picture('林', 'generated/林 1.png', 'ready'), picture('Office', 'generated/o1.png', 'ready'))
    expect(pictureProblem(agreed, seen, { images: ['generated/o1.png'] })).toContain('missing: 林 (generated/林 1.png)')
    expect(pictureProblem(agreed, seen, { images: ['./generated/林 1.png', 'generated/o1.png'] })).toBeNull()
    expect(pictureProblem(agreed, seen, { image: 'generated/first.png' })).toBeNull()
    expect(pictureProblem(library(), [], {})).toBeNull()
  })
  it('reads the file out of an address, and an unreadable record as an empty library', () => {
    expect(fileOf(url('generated/林 1.png'))).toBe('generated/林 1.png')
    expect(readLibrary(null).assets).toEqual([])
  })
})
