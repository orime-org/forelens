import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { saveProjectWorker } from '../src/main/chat-log.js'
import { readingSample } from '../src/shared/samples/reading.js'
import { launch, seededProject } from './launch.js'
import { t } from './text.js'

test('the director takes the finished film to an editing program as materials, the sound apart from the pictures', async () => {
  test.setTimeout(150_000)
  const sample = readingSample()
  const sounds = sample.sounds.map((sound) => (sound.track === 'dialogue' ? { ...sound, text: 'So you did write back.' } : sound))
  const root = seededProject('fine', { ...sample, sounds })
  saveProjectWorker(root, 'claude')
  // The line is said after nine seconds.
  const input = ['-f', 'lavfi', '-i', 'color=c=0x9a7a5a:s=854x480:r=24:d=13', '-f', 'lavfi', '-i', 'sine=f=300:d=13', '-af', 'volume=-20dB']
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', ...input, '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(root, 'done.mp4')])
  const { win } = await launch({ project: root })
  const answers = join(root, 'e2e-answers.json')
  const calls = async (who: string, list: unknown[]): Promise<string> => {
    rmSync(answers, { force: true })
    writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify(list))
    await win.getByTestId(`rail-${who}`).click()
    await win.getByTestId('composer').fill('go')
    await win.getByTestId('send').click()
    await expect.poll(() => existsSync(answers), { timeout: 100_000 }).toBe(true)
    return readFileSync(answers, 'utf8')
  }
  expect(await calls('filming', [['place_real_video', { scene: 'reading', clips: ['done.mp4'] }]])).toMatch(/real-\d+\.mp4/)
  const told = await calls('director', [
    ['export_edit', {}],
    ['export_edit', { editor: 'otio' }],
    ['export_edit', { editor: 'otio', scene: 'nowhere' }],
    ['export_film', { subtitles: 'file' }],
    ['export_film', { scene: 'nowhere' }],
  ])
  expect(told).toContain('premiere: Adobe Premiere Pro')
  expect(told).toContain('there is no scene nowhere')
  // As one video, and no longer as quiet as the clip came: a scene with lines is brought up to the level of the voices.
  const film = readdirSync(join(root, 'exports')).find((f) => f.endsWith('.mp4'))!
  expect(told).toContain(`Exported to ${join('exports', film)}, with the subtitles`)
  const loud = (file: string): number => {
    const { stderr } = spawnSync('ffmpeg', ['-nostdin', '-hide_banner', '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' })
    return Number(/mean_volume: (\S+) dB/.exec(stderr)![1])
  }
  expect(loud(join(root, 'exports', film)) - loud(join(root, 'done.mp4'))).toBeGreaterThan(6)
  const name = readdirSync(join(root, 'exports')).find((f) => f.includes('-otio-'))!
  expect(told).toContain(name)
  const folder = join(root, 'exports', name)
  const edit = readFileSync(
    join(
      folder,
      readdirSync(folder).find((f) => f.endsWith('.otio'))!,
    ),
    'utf8',
  )
  const tracks = (JSON.parse(edit) as { tracks: { children: { name: string; kind: string; children: unknown[] }[] } }).tracks.children
  expect(tracks[0]!.kind).toBe('Video')
  // Nobody took the sound apart, for want of the key: it is one track, and no sound is a video file.
  const own = tracks.find((track) => track.kind === 'Audio' && track.name === t('filmExport.editWhole'))
  expect(own).toBeDefined()
  for (const track of tracks.filter((one) => one.kind === 'Audio')) expect(JSON.stringify(track)).not.toContain('.mp4')
})
