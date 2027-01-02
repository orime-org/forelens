import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { partsOf, shotClips, turnsUnder, type EditPlan } from '../../shared/edit-plan.js'
import { finalCutXml } from '../edit-files/final-cut.js'
import { draftFile, jianyingDraft } from '../edit-files/jianying.js'
import { otioText } from '../edit-files/otio.js'
import { premiereXml } from '../edit-files/premiere.js'
import { saveEdit } from '../edit-files/save.js'

const video = { width: 864, height: 496, fps: 24 }
const plan: EditPlan = {
  title: '灯 & 雨',
  fps: 24,
  width: 854,
  height: 480,
  media: [
    { id: 'a', name: '01-雨巷.mp4', file: 'generated/a.mp4', seconds: 10, video, audio: { channels: 2, rate: 48000 } },
    { id: 'b', name: '02-预演.mp4', bytes: new Uint8Array([1]), seconds: 4, video: { ...video, fps: 30 } },
    { id: 'm', name: '配乐.mp3', file: 'audio/m.mp3', seconds: 30, audio: { channels: 1, rate: 44100 } },
  ],
  pictures: [
    { media: 'a', name: '雨巷', start: 0, end: 48, from: 1, volume: 0.5 },
    { media: 'a', name: '雨巷', start: 48, end: 120, from: 3, volume: 0.5 },
    { media: 'b', name: '预演', start: 120, end: 216, from: 0 },
  ],
  sounds: [
    {
      name: '音乐',
      clips: [
        {
          media: 'm',
          name: '配乐',
          start: 24,
          end: 216,
          from: 0,
          volume: 0.4,
          turns: [
            { frame: 0, volume: 0.4 },
            { frame: 24, volume: 0.1 },
          ],
        },
      ],
    },
  ],
  subtitles: [
    { start: 30, end: 60, text: '雨 < 停了\nThe rain stopped' },
    { start: 50, end: 80, text: '嗯' },
  ],
  srt: { name: '灯-雨.srt', text: '1' },
}

// The numbers of every such element, in the order they stand.
const numbers = (xml: string, name: string): number[] => [...xml.matchAll(new RegExp(`<${name}>(-?[\\d.]+)</${name}>`, 'g'))].map((m) => Number(m[1]))

describe('the clips of an edit', () => {
  const seconds: Record<string, number> = { 'one.mp4': 5, 'two.mp4': 8, 'rain.wav': 20, 'song.mp3': 60, 'joined.mp4': 9, 'again.mp4': 9 }
  const joined = {
    'joined.mp4': {
      clips: [
        { file: 'one.mp4', to: 4 },
        { file: 'two.mp4', from: 2, to: 7 },
      ],
      ownSound: true,
      sounds: [{ file: 'rain.wav', at: 3, volume: 0.5, music: false }],
    },
    'again.mp4': { clips: [{ file: 'joined.mp4', from: 2 }], ownSound: true, sounds: [{ file: 'song.mp3', at: 0, volume: 1, music: true }] },
  }

  it('go back to the files a finished video was put together from, also when it was put together twice', async () => {
    const { pieces, laid } = await partsOf('again.mp4', joined, async (f) => seconds[f]!)
    expect(pieces).toEqual([
      { file: 'one.mp4', at: 0, from: 2, to: 4, heard: true },
      { file: 'two.mp4', at: 2, from: 2, to: 7, heard: true },
    ])
    expect(laid).toEqual([
      { file: 'rain.wav', at: 1, from: 0, to: 6, volume: 0.5, music: false },
      { file: 'song.mp3', at: 0, from: 0, to: 7, volume: 1, music: true },
    ])
  })

  it('leave out the sound of a clip that is placed without it', async () => {
    const quiet = { 'quiet.mp4': { clips: [{ file: 'one.mp4' }, { file: 'joined.mp4', silent: true }], ownSound: true, sounds: [] } }
    const { pieces, laid } = await partsOf('quiet.mp4', { ...joined, ...quiet }, async (f) => seconds[f]!)
    expect(pieces.map((p) => p.heard)).toEqual([true, false, false])
    expect(laid).toEqual([])
  })

  it('share their cuts and never go past the end of their file', () => {
    const piece = { file: 'x', heard: true, media: 'x', name: 'x', volume: 1 }
    const clips = shotClips(
      [
        { ...piece, at: 0, from: 0, to: 4.02, seconds: 4.02 },
        { ...piece, at: 4.02, from: 1, to: 3, seconds: 9 },
      ],
      [1.5, 4.02],
      100,
      24,
    )
    expect(clips.map((c) => [c.start, c.end, c.from])).toEqual([
      [100, 136, 0],
      [136, 196, 1.5],
      [196, 244, 1],
    ])
  })

  it('turn music down before a line and up after it', () => {
    const turns = turnsUnder(1, -20, [{ from: 2, to: 3 }], 0, 100, 10)!
    expect(turns.map((k) => [k.frame, Math.round(k.volume * 100)])).toEqual([
      [0, 100],
      [17, 100],
      [20, 10],
      [30, 10],
      [36, 100],
      [100, 100],
    ])
    expect(turnsUnder(1, 0, [{ from: 2, to: 3 }], 0, 240, 24)).toBeUndefined()
  })
})

describe('the project files of editing programs', () => {
  it('Premiere Pro and DaVinci Resolve: clips side by side, each file written out once, words made safe', () => {
    const xml = premiereXml(plan, '/out/灯 雨')
    expect(xml).toContain('<name>灯 &amp; 雨</name>')
    expect(xml.match(/<pathurl>/g)).toHaveLength(3)
    expect(xml).toContain('<pathurl>file://localhost/')
    expect(xml).toContain(`/out/${encodeURIComponent('灯 雨')}/${encodeURIComponent('01-雨巷.mp4')}`)
    // Three pictures, two of them with the two channels of their sound, and the music.
    expect(numbers(xml, 'start')).toEqual([0, 48, 120, 0, 48, 0, 48, 24])
    expect(numbers(xml, 'end')).toEqual([48, 120, 216, 48, 120, 48, 120, 216])
    // In frames of each clip's own file.
    expect(numbers(xml, 'in').slice(1, 4)).toEqual([24, 72, 0])
    expect(numbers(xml, 'out').slice(1, 4)).toEqual([72, 144, 120])
  })

  it('Final Cut Pro: sounds and subtitles hang onto the picture they begin with', () => {
    const xml = finalCutXml(plan, '/out')
    expect(xml).toMatch(/<asset-clip ref="m" name="配乐" lane="-1" offset="48\/24s" start="0s" duration="192\/24s"/)
    expect(xml).toMatch(/<title ref="title" name="雨 &lt; 停了&#10;The rain stopped" lane="1" offset="54\/24s"/)
    expect(xml).toMatch(/<title ref="title" name="嗯" lane="2" offset="74\/24s"/)
    expect(xml).toContain('<conform-rate scaleEnabled="0" srcFrameRate="30"/>')
  })

  it('OpenTimelineIO: a gap before what begins later', () => {
    const { tracks } = JSON.parse(otioText(plan)) as { tracks: { children: { name: string; children: { OTIO_SCHEMA: string }[] }[] } }
    expect(tracks.children.map((t) => [t.name, t.children.map((c) => c.OTIO_SCHEMA)])).toEqual([
      ['V1', ['Clip.2', 'Clip.2', 'Clip.2']],
      ['A1', ['Clip.2', 'Clip.2']],
      ['音乐', ['Gap.1', 'Clip.2']],
    ])
  })

  it('剪映: times in microseconds, music turned down on its own clock, every material in the library', () => {
    interface Draft {
      duration: number
      materials: Record<string, { id: string; path: string; content: string }[]>
      tracks: {
        type: string
        segments: {
          material_id: string
          target_timerange: object
          source_timerange: object
          common_keyframes: { keyframe_list: { time_offset: number }[] }[]
        }[]
      }[]
    }
    const made = jianyingDraft(plan, 'jianying', { name: 'n', folder: '/d/n', drafts: '/d', now: 1 })
    const info = JSON.parse(JSON.stringify(made.info)) as Draft
    const meta = made.meta as { draft_materials: { type: number; value: object[] }[] }
    expect(info.duration).toBe(9_000_000)
    expect(info.tracks.map((t) => [t.type, t.segments.length])).toEqual([
      ['video', 3],
      ['text', 1],
      ['text', 1],
      ['audio', 1],
    ])
    expect(info.tracks[0]!.segments[1]).toMatchObject({
      target_timerange: { start: 2_000_000, duration: 3_000_000 },
      source_timerange: { start: 3_000_000, duration: 3_000_000 },
    })
    expect(info.tracks[3]!.segments[0]!.common_keyframes[0]!.keyframe_list.map((k) => k.time_offset)).toEqual([0, 1_000_000])
    const ids = new Set(Object.values(info.materials).flatMap((all) => all.map((m) => m.id)))
    for (const t of info.tracks) for (const s of t.segments) expect(ids).toContain(s.material_id)
    expect(meta.draft_materials[0]!.value).toHaveLength(3)
    const styles = (JSON.parse(info.materials.texts![0]!.content) as { styles: { range: number[] }[] }).styles
    expect(styles.map((s) => s.range)).toEqual([
      [0, 7],
      [7, 23],
    ])
  })

  it('are saved with all their files, among the drafts of the program when it has some, and nothing half done is left', async () => {
    const root = mkdtempSync(join(tmpdir(), 'edit-'))
    for (const [file, bytes] of [
      ['generated/a.mp4', 'a'],
      ['audio/m.mp3', 'm'],
    ] as const) {
      mkdirSync(join(root, file, '..'), { recursive: true })
      writeFileSync(join(root, file), bytes)
    }
    const beside = join(root, 'exports')
    const xml = await saveEdit('resolve', plan, root, beside, root)
    expect(readdirSync(dirname(xml)).sort()).toEqual([...plan.media.map((m) => m.name), plan.srt!.name, basename(xml)].sort())

    await expect(saveEdit('jianying', plan, root, beside, root)).rejects.toThrow('no drafts folder')
    const drafts = join(root, 'my drafts')
    mkdirSync(drafts)
    const config = join(root, process.platform === 'win32' ? 'AppData/Local' : 'Movies', 'JianyingPro/User Data/Config')
    mkdirSync(config, { recursive: true })
    writeFileSync(join(config, 'globalSetting'), `[General]\ncurrentCustomDraftPath=${drafts}\n`)
    if (process.platform === 'darwin') {
      const draft = await saveEdit('jianying', plan, root, beside, root)
      expect(readdirSync(draft).sort()).toEqual([draftFile(), 'draft_meta_info.json', 'media'].sort())
      expect(readFileSync(join(draft, 'media', '配乐.mp3'), 'utf8')).toBe('m')
      const outside = { ...plan, media: plan.media.map((m) => (m.id === 'm' ? { ...m, file: '../secret' } : m)) }
      await expect(saveEdit('jianying', outside, root, beside, root)).rejects.toThrow()
      expect(readdirSync(drafts)).toHaveLength(1)
    }
  })
})
