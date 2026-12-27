import { describe, expect, it } from 'vitest'
import {
  fileOf,
  loneFrames,
  onlyTimbre,
  pictureProblem,
  pictureTooMany,
  readLibrary,
  seenIn,
  speakersIn,
  voiceProblem,
  type Library,
} from '../workspace/pictures.js'

const url = (file: string): string => `forelens-file://project/${file.split('/').map(encodeURIComponent).join('/')}`
const picture = (name: string, file: string, step: 'ready' | 'verifying'): Library['assets'][number] => ({
  id: file,
  kind: name === 'Office' ? 'location' : 'reference',
  owner: null,
  label: name,
  name,
  url: url(file),
  media: 'image',
  source: 'generated',
  step,
  trial: false,
})
const library = (...assets: Library['assets']): Library => ({
  scenes: [{ id: 's1', title: 'One', set: { name: 'Office' } }],
  script: {
    sections: [{ id: 'x', sceneId: 's1', heading: 'INT. OFFICE', blocks: [{ id: 'b', type: 'character', text: '林 (V.O.)' }] }],
  } as unknown as Library['script'],
  assets,
  agents: [{ boundEntityId: '林' }, { boundEntityId: 'Mei' }, {}],
})

describe('the pictures a video is made from', () => {
  it('counts who speaks, who stands in the set and the place', () => {
    expect(seenIn(library(), 's1', ['Mei', 'Passer-by'])).toEqual(['林', 'Mei', 'Office'])
  })
  it('takes one picture of each person and thing, and no part cut out of one', () => {
    const all = library(
      picture('林', 'generated/lin.png', 'ready'),
      picture('Office', 'generated/office.png', 'ready'),
      { ...picture('Bag', 'generated/bag.png', 'ready'), base: true },
      picture('Bag', 'generated/bag-2.png', 'ready'),
      { ...picture('Cloth', 'renders/cloth.png', 'ready'), base: true },
    )
    const seen = ['林', 'Office', 'Bag', 'Cloth']
    const images = ['generated/lin.png', 'generated/office.png', 'generated/bag.png', 'renders/cloth.png']
    expect(pictureTooMany(all, seen, { images })).toBeNull()
    expect(pictureTooMany(all, seen, { images: [...images, 'generated/moment.png', 'assets/originals/mood.jpg'] })).toBeNull()
    const more = pictureTooMany(all, seen, { images: [...images, 'generated/bag-2.png', 'renders/bag-strap.png'] })
    expect(more).toContain('generated/bag-2.png (Bag, which generated/bag.png shows); renders/bag-strap.png (a part')
    expect(more).not.toContain('renders/cloth.png')
  })
  it('turns a video down until every picture is there, in use and in the input', () => {
    const seen = ['林', 'Office']
    expect(pictureProblem(library(), seen, {})).toContain('no picture of: 林, Office')
    const waiting = library(picture('林', 'generated/林 1.png', 'verifying'), picture('Office', 'generated/o1.png', 'ready'))
    expect(pictureProblem(waiting, seen, {})).toContain('No picture is in use yet of: 林 (generated/林 1.png)')
    const agreed = library(picture('林', 'generated/林 1.png', 'ready'), picture('Office', 'generated/o1.png', 'ready'))
    expect(pictureProblem(agreed, seen, { images: ['generated/o1.png'] })).toContain('missing: 林 (generated/林 1.png)')
    expect(pictureProblem(agreed, seen, { images: ['./generated/林 1.png', 'generated/o1.png'] })).toBeNull()
    expect(pictureProblem(agreed, seen, { image: 'generated/first.png' })).toBeNull()
    expect(pictureProblem(library(), [], {})).toBeNull()
  })
  it('asks for the voice of everyone whose line is in the clip, and the same file every time', () => {
    const blocks = [
      ['character', '林 (V.O.)'],
      ['dialogue', '（压低声音）他说过的。会回来。'],
      ['character', 'Mei'],
      ['dialogue', 'Who said so?'],
      ['character', 'Passer-by'],
      ['dialogue', 'Hello!'],
    ].map(([type, text]) => ({ type, text }))
    const spoken = (...assets: Library['assets']): Library => ({
      ...library(...assets),
      script: { sections: [{ sceneId: 's1', blocks }] } as unknown as Library['script'],
    })
    expect(speakersIn(spoken(), ['s1'])).toEqual(['林', 'Mei'])
    expect(speakersIn(spoken(), ['s2'])).toEqual([])
    expect(speakersIn(spoken(), ['s1'], '林 says: “会回来”')).toEqual(['林'])
    expect(speakersIn(spoken(), ['s1'], 'Mei: "WHO said so"')).toEqual(['Mei'])
    expect(speakersIn(spoken(), ['s1'], '压低声音, nobody speaks')).toEqual([])

    const voice = (step: 'ready' | 'verifying'): Library['assets'][number] => ({ ...picture('林', 'audio/林.wav', step), media: 'audio', kind: 'sound' })
    expect(voiceProblem(spoken(picture('林', 'generated/林 1.png', 'ready')), ['林'], {}, true)).toContain('no voice of: 林')
    expect(voiceProblem(spoken(voice('verifying')), ['林'], {}, true)).toContain('No voice is in use yet of: 林 (audio/林.wav)')
    const agreed = spoken(voice('ready'))
    expect(voiceProblem(agreed, ['林'], {}, true)).toContain('missing: 林 (audio/林.wav)')
    expect(voiceProblem(agreed, ['林'], { image: 'a.png' }, false)).toContain('takes no `audios`')
    for (const input of [{ audios: ['./audio/林.wav'] }, { video: 'generated/before.mp4' }, { generate_audio: false }])
      expect(voiceProblem(agreed, ['林'], input, true)).toBeNull()
    expect(voiceProblem(spoken(), [], {}, false)).toBeNull()
    // The words of the recording stay out of the clip, told once; music given beside it is taken as it is.
    const told = onlyTimbre(agreed, { prompt: '{{ref:audios:2}}是林', audios: ['audio/song.wav', './audio/林.wav'] })
    expect(told['prompt']).toMatch(/^\{\{ref:audios:2\}\}是林\n\{\{ref:audios:2\}\} 只取音色/)
    expect(onlyTimbre(agreed, told)).toBe(told)
    expect(String(onlyTimbre(agreed, { prompt: 'Lin', audios: ['audio/林.wav'] })['prompt'])).toContain('only the timbre from {{ref:audios:1}}')
    // A voice is no picture.
    expect(pictureProblem(agreed, ['林'], {})).toContain('no picture of: 林')
  })
  it('finds a first frame that was generated by itself', () => {
    const place = 'generated/office-aaaaaaaa-0.png'
    const kept = library(picture('Office', place, 'ready'))
    const alone = { file: 'generated/one-bbbbbbbb-0.png', from: [place, 'renders/s1/a.png'] }
    const other = { file: 'generated/two-cccccccc-0.png', from: [place, 'renders/s1/b.png'] }
    const set = [0, 1].map((n) => ({ file: `generated/set-dddddddd-${n}.png`, from: [place] }))
    const later = { file: 'generated/later-eeeeeeee-0.png', from: [set[1]!.file] }
    const made = [{ file: place, from: [] }, alone, other, ...set, later, { file: 'generated/clip-ffffffff-0.mp4', from: [alone.file] }]
    const lone = (image: string, end_image?: string): string[] => loneFrames(kept, made, { image, end_image })
    expect(lone(alone.file)).toEqual([alone.file])
    expect(lone(`./${set[0]!.file}`, other.file)).toEqual([other.file])
    expect(lone(set[0]!.file, later.file)).toEqual([])
    expect(lone('assets/given.png')).toEqual([])
    // The first one made of a place in use has no other to go by.
    const atPlace = { ...kept, scenes: [{ id: 's1', title: '', set: { name: 'Office' } }] }
    expect(loneFrames(atPlace, [{ file: place, from: [] }, alone], { image: alone.file })).toEqual([])
    expect(loneFrames(atPlace, made, { image: alone.file })).toEqual([alone.file])
    expect(loneFrames(kept, [{ file: alone.file }], { image: alone.file })).toEqual([alone.file])
  })
  it('reads the file out of an address, and an unreadable record as an empty library', () => {
    expect(fileOf(url('generated/林 1.png'))).toBe('generated/林 1.png')
    expect(readLibrary(null).assets).toEqual([])
  })
})
