import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  filesInState,
  onlyShots,
  pictureProblem,
  pictureTooMany,
  statesIn,
  thingsIn,
  wholePictures,
  type Library,
  type Made,
} from '../../shared/workspace/pictures.js'
import { drawnFromProblem, madeForScene, madeOutOf, mendsItself, oldAmong, replacedIn, traced } from '../../shared/workspace/roots.js'
import { BreakdownSchema, statesProblem } from '../../shared/workspace/breakdown.js'
import { leftWithout, placeInLibrary, scenesBeside } from '../film-library.js'
import { noteTrace } from '../../renderer/src/app/agent-runs.js'
import { madeFiles, madeFrom, noteMaker } from '../made-by.js'

const picture = (shows: string, file: string, more: object = {}): Library['assets'][number] =>
  ({
    id: file,
    kind: 'reference',
    label: shows,
    name: shows,
    media: 'image',
    step: 'ready',
    source: 'generated',
    trial: false,
    owner: null,
    url: `forelens-file://project/${encodeURI(file)}`,
    ...more,
  }) as Library['assets'][number]
const states = [
  { name: 'Table', state: 'on its side', changes: 'lies on its long side', stays: 'the wood and the scratches', shots: [2] },
  { name: 'Boy', state: 'old', changes: 'grey hair', stays: 'the eyes' },
  { name: 'Boy', state: 'old, in a coat', of: 'old', changes: 'a coat', stays: 'the face' },
]
const film = (...assets: Library['assets']): Library =>
  ({
    assets,
    agents: [],
    script: { sections: [] },
    scenes: [
      { id: 's1', title: 'One', summary: 'The Table stands by the door', set: { name: 'Shop' } },
      { id: 's2', title: 'Two', summary: 'the Table falls', set: { name: 'Shop' }, states: structuredClone(states) },
    ],
  }) as unknown as Library
const base = picture('Table', 'generated/table.png', { base: true })
const fallen = picture('Table', 'generated/fallen.png', { state: 'on its side' })
const made: Made[] = [
  { file: 'generated/table.png', from: [] },
  { file: 'generated/fallen.png', from: ['generated/table.png'] },
  { file: 'generated/copy.png', from: ['generated/fallen.png'] },
  { file: 'generated/two.mp4', from: ['renders/s2/cut-white-aaaaaaaa.mp4', 'generated/fallen.png', 'generated/table.png'] },
  { file: 'renders/s2/real-1.mp4', from: ['generated/two.mp4'] },
]

describe('one base picture, and what is drawn from it', () => {
  it('holds a clip against the scenes it meets, where it begins or ends its own', () => {
    const film = ['a', 'b', 'c'].map((id) => ({ id, title: id.toUpperCase(), file: id === 'c' ? null : `${id}.mp4` }))
    const met = (scene: string, from: number, to: number): string[] => scenesBeside(film, { scene, from, to }, 100).map((x) => `${x.side} ${x.of}`)
    expect(met('b', 0, Infinity)).toEqual(['before A'])
    expect(met('b', 40, 100)).toEqual([])
    expect(met('a', 60, 100)).toEqual(['after B'])
    expect(met('gone', 0, 100)).toEqual([])
  })
  it('knows how a thing looks in each scene', () => {
    const library = film(base, fallen)
    expect(statesIn(library, 'Table', ['s1'])).toEqual([null])
    expect(statesIn(library, 'Table', ['s2'])).toEqual(['on its side', null])
    expect(statesIn(library, 'Boy', ['s2'])).toEqual(['old', 'old, in a coat'])
    // On its side in every shot planned, it is nowhere seen as on its base picture.
    const whole = film(base, fallen)
    whole.scenes[1]!.summary = 'the Table falls\n1. Before it.\n2. It lies there.'
    expect(statesIn(whole, 'Table', ['s2'])).toEqual(['on its side', null])
    whole.scenes[1]!.states![0]!.shots = [1, 2]
    expect(statesIn(whole, 'Table', ['s2'])).toEqual(['on its side'])
    expect(filesInState(library, 'Table', null)).toEqual(['generated/table.png'])
    expect(filesInState(library, 'Table', 'on its side')).toEqual(['generated/fallen.png'])
    expect(thingsIn(library, ['s1'], [])).toEqual(['Table'])
    expect(thingsIn(library, ['s1'], [], '')).not.toContain('Knife')
  })
  it('asks a clip of some shots only for what those shots show', () => {
    const library = film(base, fallen, picture('Bowl', 'generated/bowl.png', { base: true }))
    library.scenes[1]!.summary = 'the Table falls and the Bowl with it\n1. The Table stands.\n2. The Table lies there.\n3. The Bowl alone.'
    const wants = (...shots: number[]): (string | null)[] => statesIn(onlyShots(library, 's2', shots), 'Table', ['s2'])
    expect([wants(1), wants(2), wants(1, 2)]).toEqual([[null], ['on its side'], ['on its side', null]])
    expect(thingsIn(onlyShots(library, 's2', [2]), ['s2'], [])).toEqual(['Table'])
    expect(thingsIn(onlyShots(library, 's2', [3]), ['s2'], [])).toEqual(['Bowl'])
  })
  it('takes a part cut out of a picture for that picture, and one drawn from it for another', () => {
    const library = film(base)
    const all = [...made, { file: 'renders/half.png', from: ['generated/table.png'] }, { file: 'renders/leg.png', from: ['renders/half.png'] }]
    all.push({ file: 'renders/frames/last.jpg', from: ['generated/two.mp4'] }, { file: 'renders/last-cut.png', from: ['renders/frames/last.jpg'] })
    const problem = (...images: string[]): string | null => {
      const input = wholePictures(library, all, { images })
      return pictureProblem(library, ['Table'], input, ['s1']) ?? pictureTooMany(library, ['Table'], input, ['s1'])
    }
    expect(problem('./renders/leg.png')).toBeNull()
    expect(problem('renders/leg.png', 'renders/half.png')).toBeNull()
    expect(problem('generated/copy.png')).toContain('missing: Table')
    // The last frame of the clip before goes in beside the pictures, and takes the place of none. A still of the set does not.
    expect(problem('renders/leg.png', 'renders/last-cut.png')).toBeNull()
    expect(problem('renders/last-cut.png')).toContain('missing: Table')
    expect(problem('renders/leg.png', 'renders/s1/cut-frame-3.jpg')).toContain('Take out')
    // The picture in use can itself be cut out of another, and a part of it stands for it.
    const cut = film(picture('Table', 'renders/half.png', { base: true }))
    for (const file of ['renders/half.png', 'renders/leg.png'])
      expect(pictureProblem(cut, ['Table'], wholePictures(cut, all, { images: [file] }), ['s1'])).toBeNull()
    // A part kept under the name of the thing stands for its base picture too; one drawn anew, or out of use, does not.
    const kept = film(picture('Table', 'generated/table.png', { base: true }), picture('Table', 'renders/leg.png'), picture('Table', 'generated/copy.png'))
    const asKept = (file: string): string | null => {
      const input = wholePictures(kept, all, { images: [file] })
      return pictureProblem(kept, ['Table'], input, ['s1']) ?? pictureTooMany(kept, ['Table'], input, ['s1'])
    }
    expect(asKept('renders/leg.png')).toBeNull()
    expect(asKept('generated/copy.png')).toContain('missing: Table')
    kept.assets[1]!.step = 'verifying'
    expect(asKept('renders/leg.png')).toContain('missing: Table')
  })
  it('gives a clip the base picture, and the state where the plan has it', () => {
    const library = film(base, fallen)
    expect(pictureProblem(library, ['Table'], { images: ['generated/table.png'] }, ['s1'])).toBeNull()
    expect(pictureProblem(library, ['Table'], { images: ['generated/table.png', 'generated/fallen.png'] }, ['s1'])).toContain('otherwise in these scenes')
    expect(pictureProblem(library, ['Table'], { images: ['generated/table.png'] }, ['s2'])).toContain('Table as "on its side" (generated/fallen.png)')
    expect(pictureProblem(film(base), ['Table'], {}, ['s2'])).toContain('no picture of: Table as "on its side"')
    const several = film(picture('Table', 'a.png'), picture('Table', 'b.png'))
    expect(pictureProblem(several, ['Table'], { images: ['a.png', 'b.png'] }, ['s1'])).toContain('none is the base picture of: Table (a.png, b.png)')
  })
  it('asks for no picture of what only stands elsewhere or lies otherwise', () => {
    const library = film(base)
    library.scenes[1]!.states![0]!.pictured = false
    expect(pictureProblem(library, ['Table'], { images: ['generated/table.png'] }, ['s2'])).toBeNull()
    expect(pictureProblem(library, ['Table'], { images: [] }, ['s2'])).toContain('generated/table.png')
    library.scenes[1]!.states![0]!.pictured = true
    expect(pictureProblem(library, ['Table'], { images: ['generated/table.png'] }, ['s2'])).toContain('no picture of')
  })
  it('says how a state without a picture of its own follows another state than the base', () => {
    const library = film(base, fallen)
    library.scenes[1]!.states!.push({ name: 'Table', state: 'carried', changes: 'in two hands', stays: 'the wood', pictured: false })
    const ask = (): string | null => pictureProblem(library, ['Table'], { images: ['generated/fallen.png'] }, ['s2'])
    expect(ask()).toContain('have the director write "of": "on its side" into that state')
    library.scenes[1]!.states!.at(-1)!.of = 'on its side'
    expect(ask()).toBeNull()
    // A shot that no state is named for shows it as on its base picture.
    library.scenes[1]!.summary = '1. A | wide\n2. B | close'
    library.scenes[1]!.states!.at(-1)!.shots = [2]
    expect(ask()).toContain('have the director add those shots to that state')
    library.scenes[1]!.states![0]!.shots = [1, 2]
    expect(ask()).toBeNull()
  })
  it('draws every other picture from the base picture itself', () => {
    const library = film(base, fallen, picture('Boy', 'boy.png'))
    const ask = (shows: string, images: string[], more: object = {}): string | null => drawnFromProblem(library, { shows, ...more }, { images })
    expect(ask('Table', ['generated/table.png'], { state: 'on its side' })).toBeNull()
    expect(ask('Table', ['generated/fallen.png'])).toContain('put it into `images`, and take out generated/fallen.png')
    expect(ask('Table', ['generated/table.png', 'generated/fallen.png'])).toContain('take out generated/fallen.png')
    expect(ask('Table', [], { anew: 'the user wants a round one' })).toBeNull()
    expect(ask('Table', ['generated/table.png', 'renders/s1/set-1-a.jpg'], { anew: 'its drawer is missing' })).toBeNull()
    expect(ask('Table', ['generated/shop.png', 'generated/table.png'], { anew: 'another table than in the shop' })).toContain(
      'Take generated/table.png out of `images`',
    )
    // What the user chose on a card goes in, whatever it was drawn over.
    const chosen = { shows: 'Table', anew: 'its leg is on the wrong side' }
    expect(drawnFromProblem(library, chosen, { images: ['renders/s1/set-1-a.jpg', 'generated/fallen.png'] }, [], ['generated/fallen.png'])).toBeNull()
    expect(ask('Table', ['generated/table.png'], { state: 'burnt' })).toContain('knows no state "burnt"')
    expect(ask('Boy', ['boy.png'], { state: 'old, in a coat' })).toContain('of which no picture is in use yet')
    expect(ask('Lamp', [])).toBeNull()
    // A view drawn from the base picture is mended, alone or beside it, and what comes of that is not.
    const views = film(base, picture('Table', 'generated/view.png'), picture('Table', 'generated/mended.png'))
    const mend = (view: string, ...more: string[]): string | null =>
      drawnFromProblem(views, { shows: 'Table' }, { images: [view, ...more] }, [
        { file: 'generated/view.png', from: ['generated/table.png', 'renders/s1/set-1-a.jpg'] },
        { file: 'generated/mended.png', from: ['generated/view.png', 'generated/table.png'] },
      ])
    expect(mend('generated/view.png', 'generated/table.png')).toBeNull()
    expect(mend('generated/view.png')).toBeNull()
    expect(mend('generated/mended.png')).toContain('take out generated/mended.png')
    expect(mend('generated/mended.png', 'generated/table.png')).toContain('take out generated/mended.png')
  })
  it('lets a candidate that is not in use be mended beside the base picture, unless it was made from something old', () => {
    const candidate = picture('Table', 'generated/view.png', { step: 'review' })
    const library = film(base, candidate, picture('Lamp', 'lamp.png', { base: true }), picture('Lamp', 'old-lamp.png', { step: 'review' }))
    const of = (from: string[]): Made[] => [{ file: 'generated/view.png', from }]
    const sources = ['generated/view.png', 'generated/table.png']
    expect(drawnFromProblem(library, { shows: 'Table' }, { images: sources }, of(['generated/table.png']))).toBeNull()
    expect(oldAmong(library, of(['generated/table.png']), sources, 'Table')).toEqual([])
    expect(oldAmong(library, of(['generated/table.png', 'old-lamp.png']), sources, 'Table')).toEqual(['generated/view.png'])
    // Into a picture of anything else a candidate does not go.
    expect(oldAmong(library, of(['generated/table.png']), sources, 'Lamp')).toEqual(['generated/view.png'])
    expect(oldAmong(library, of(['generated/table.png']), sources)).toEqual(['generated/view.png'])
    expect(oldAmong(library, of(['old-lamp.png']), sources, 'Table', true)).toEqual([])
  })
  it('lets a picture something is wrong with go into its own mending, and into nothing else', () => {
    const library = film(base, fallen, picture('Table', 'generated/view.png', { step: 'review' }))
    const goes = (file: string, shows: string | undefined, more: object = {}): boolean => mendsItself(library, file, { shows, ...more })
    expect(goes('generated/view.png', 'Table')).toBe(true)
    expect(goes('generated/view.png', 'Table', { anew: 'the lamp is lit in it' })).toBe(true)
    expect(goes('generated/view.png', undefined)).toBe(false)
    expect(goes('generated/view.png', 'Lamp')).toBe(false)
    expect(goes('generated/view.png', 'Table', { state: 'on its side' })).toBe(false)
    expect(goes('generated/fallen.png', 'Table', { state: 'on its side' })).toBe(true)
    // What is wrong with the base picture comes into every view of it, and goes only with a new one.
    expect(goes('generated/table.png', 'Table')).toBe(false)
    expect(goes('generated/table.png', 'Table', { anew: 'its drawer is missing' })).toBe(true)
  })
  it('takes into use only what comes from the base picture, and says what goes out', () => {
    const library = film(base, fallen)
    const put = (file: string, more: object = {}): ReturnType<typeof placeInLibrary> =>
      placeInLibrary(library, made, file, { shows: 'Table', in_use: true, ...more })
    expect(placeInLibrary(film(), [], 'x.png', { shows: 'Table', in_use: true })).toEqual({ name: 'Table', out: [], base: true })
    // Mended once on itself, as the drawing of it allows, it still counts as drawn from the base; mended again it does not.
    expect(put('generated/copy.png', { state: 'on its side' })).toEqual({ name: 'Table', state: 'on its side', out: ['generated/fallen.png'] })
    const again = [...made, { file: 'generated/twice.png', from: ['generated/copy.png'] }]
    expect(placeInLibrary(library, again, 'generated/twice.png', { shows: 'Table', in_use: true, state: 'on its side' })).toContain('a copy of a copy')
    // A part cut out of the base picture, and that cut once more, are still the base picture.
    const cut = [
      { file: 'renders/part.png', from: ['generated/table.png'] },
      { file: 'renders/leg.png', from: ['renders/part.png'] },
      { file: 'generated/snowy.png', from: ['renders/leg.png'] },
    ]
    const snowy = { shows: 'Table', state: 'on its side' }
    expect(placeInLibrary(library, cut, 'generated/snowy.png', { ...snowy, in_use: true })).toMatchObject({ state: 'on its side' })
    expect(drawnFromProblem(library, snowy, { images: ['renders/leg.png'] }, cut)).toBeNull()
    expect(put('new.png')).toContain('was not drawn from generated/table.png')
    // The only picture of a state is missed when it goes, with all that was made from it.
    expect(leftWithout(library, made, 'generated/fallen.png')).toContain('No picture of Table as "on its side" is in use any more')
    expect(leftWithout(library, made, 'generated/fallen.png')).toContain('generated/two.mp4')
    expect(leftWithout(library, made, 'generated/copy.png')).toBeNull()
    expect(put('new.png', { base: true })).toContain('Say in `because`')
    expect(put('new.png', { base: true, because: 'the user wants a round one' })).toEqual({
      name: 'Table',
      base: true,
      out: ['generated/table.png', 'generated/fallen.png'],
    })
    expect(
      placeInLibrary(library, [...made, { file: 'again.png', from: ['generated/table.png'] }], 'again.png', {
        shows: 'Table',
        in_use: true,
        state: 'on its side',
      }),
    ).toEqual({ name: 'Table', state: 'on its side', out: ['generated/fallen.png'] })
    expect(put('generated/table.png', { in_use: false })).toContain('is the base picture of Table')
  })
  it('keeps a place seen from another side beside the one in use, in the same state', () => {
    const shop = (file: string, more: object = {}): Library['assets'][number] => picture('Shop', file, { kind: 'location', ...more })
    const night = { state: 'at night' }
    const library = film(shop('generated/shop.png', { base: true }), shop('generated/night.png', night), shop('generated/night-behind.png', night))
    library.scenes[0]!.states = [...(library.scenes[0]!.states ?? []), { name: 'Shop', state: 'at night', changes: 'dark', stays: 'the furniture' }]
    const over = (still: string, ...from: string[]): string[] => [`renders/s1/cut-frame-${still}-empty.jpg`, 'generated/shop.png', ...from]
    const shots = [
      { file: 'generated/night.png', from: over('200') },
      { file: 'generated/night-behind.png', from: over('10') },
      { file: 'generated/door.png', from: over('90', 'generated/night.png') },
      { file: 'generated/night-mended.png', from: ['generated/night.png', 'generated/shop.png'] },
    ]
    const put = (file: string): ReturnType<typeof placeInLibrary> => placeInLibrary(library, shots, file, { shows: 'Shop', in_use: true, ...night })
    expect(put('generated/door.png')).toMatchObject({ out: [] })
    // The same side drawn again takes its place, and what was made from that one goes with it.
    expect(put('generated/night-mended.png')).toMatchObject({ out: ['generated/night.png'] })
    shots[1]!.from.push('generated/night.png')
    expect(put('generated/night-mended.png')).toMatchObject({ out: ['generated/night.png', 'generated/night-behind.png'] })
  })
  it('finds everything a change touches, up to the finished scene', () => {
    expect(madeOutOf(made, ['generated/table.png'])).toEqual(['generated/fallen.png', 'generated/copy.png', 'generated/two.mp4', 'renders/s2/real-1.mp4'])
    const now = film(
      { ...base, base: undefined, step: 'verifying' } as typeof base,
      { ...fallen, step: 'verifying' },
      picture('Table', 'new.png', { base: true }),
    )
    expect(replacedIn(film(base, fallen), made, 'renders/s2/real-1.mp4')).toEqual([])
    expect(replacedIn(now, made, 'renders/s2/real-1.mp4').map((x) => x.file)).toEqual(['generated/fallen.png', 'generated/table.png'])
    expect(replacedIn(now, made, 'generated/table.png')).toEqual([])
    expect(replacedIn(now, made, 'generated/table.png', true)).toHaveLength(1)
    expect(
      replacedIn(
        now,
        made.map((m) => (m.file === 'generated/two.mp4' ? { ...m, asIs: true as const } : m)),
        'renders/s2/real-1.mp4',
      ),
    ).toEqual([])
    expect(madeForScene(now, made, 's2')).toEqual(['generated/two.mp4', 'renders/s2/real-1.mp4'])
    const told = traced(film(base, fallen), made, 'generated/two.mp4')
    expect(told).toContain('- generated/fallen.png (Table as "on its side", which differs from the base picture in this: lies on its long side')
    expect(told).toContain('- renders/s2/real-1.mp4')
  })
  it('tells with a note where the thing came from and what it went into', () => {
    const files = made.map((m, i) => ({ path: m.file, url: '', at: i, ...(m.from ? { from: m.from } : {}) })).reverse()
    const ws = (on: object): Parameters<typeof noteTrace>[0] =>
      ({ ...film(base, fallen), generations: [], annotations: [{ id: 'n', taskId: 't', text: 'the table is another one', on }] }) as unknown as Parameters<
        typeof noteTrace
      >[0]
    const onClip = noteTrace(ws({ kind: 'file', path: 'generated/two.mp4', seconds: 2 }), 't', files)
    expect(onClip).toContain('- generated/table.png (the base picture of Table)')
    expect(onClip).toContain('Made from it, and affected by every change of it:\n- renders/s2/real-1.mp4')
    expect(noteTrace(ws({ kind: 'scene', sceneId: 's2' }), 't', files)).toContain('- generated/two.mp4')
    expect(noteTrace(ws({ kind: 'script', quote: 'a' }), 't', files)).toBe('')
    expect(noteTrace(ws({ kind: 'scene', sceneId: 's2' }), 'other', files)).toBe('')
  })
  it('keeps where a file came from when it is noted again', () => {
    const root = mkdtempSync(join(tmpdir(), 'forelens-roots-'))
    noteMaker(root, 'b.png', 'filming', ['a.png'])
    noteMaker(root, 'b.png', 'director')
    noteMaker(root, 'b.png', 'filming', undefined, { asIs: true })
    expect(madeFrom(root, 'b.png')).toEqual(['a.png'])
    expect(madeFiles(root)).toEqual([{ file: 'b.png', by: 'filming', from: ['a.png'], asIs: true }])
    rmSync(root, { recursive: true })
  })
  it('wants one state to be the same words in every scene', () => {
    const plan = (...scenes: object[]): string | null =>
      statesProblem(
        BreakdownSchema.parse({
          scenes: scenes.map((s, i) => ({ title: `S${i}`, shots: [{ title: 'A', description: 'b' }], ...s })),
          props: [{ name: 'Knife', description: 'a short knife' }],
        }),
      )
    const juicy = { name: 'Knife', state: 'with juice', changes: 'red juice on the blade', stays: 'the handle' }
    expect(plan({ states: [juicy] }, { states: [juicy] })).toBeNull()
    expect(plan({ states: [juicy] }, { states: [{ ...juicy, changes: 'some juice' }] })).toContain('described otherwise in S1 than in S0')
    expect(plan({ states: [{ ...juicy, name: 'Sword' }] })).toContain('is no character, place or prop')
    expect(plan({ states: [{ ...juicy, of: 'drawn' }] })).toContain('no scene names')
    expect(plan({ states: [{ ...juicy, shots: [4] }] })).toContain('has no shot 4')
  })
})
