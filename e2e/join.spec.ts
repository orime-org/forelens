import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { saveProjectWorker } from '../src/main/chat-log.js'
import { launch, seededProject } from './launch.js'

const pixels = (file: string): Buffer =>
  execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=out_color_matrix=bt709', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], {
    maxBuffer: 1 << 24,
  })
// The columns of a picture 854 wide that are light, and its colour near the left edge.
const seen = (file: string): { light: number[]; ground: number[] } => {
  const row = pixels(file).subarray(240 * 854 * 3, 241 * 854 * 3)
  return { light: Array.from({ length: 854 }, (_, x) => x).filter((x) => row[x * 3 + 1]! > 170), ground: [...row.subarray(120, 123)] }
}

test('a clip as wide as a sample, taken over and over, stays where it is and keeps its colours', async () => {
  const root = seededProject('join')
  saveProjectWorker(root, 'claude')
  const line = 'color=c=0x9a7a5a:s=854x480:r=24:d=1,drawbox=x=836:y=0:w=10:h=480:color=white:t=fill,format=yuv420p'
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', line, '-crf', '12', join(root, 'line.mp4')])
  const taken = ['line.mp4', 'renders/clips/line-0-1.mp4', 'renders/clips/line-0-1-0-1.mp4']
  writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify(taken.map((file) => ['take_clip', { file, from: 0, to: 1 }])))
  const { app, win } = await launch({ project: root })
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  await expect.poll(() => existsSync(join(root, 'e2e-answers.json')), { timeout: 60_000 }).toBe(true)
  await app.close()
  const [first, last] = [seen(join(root, 'line.mp4')), seen(join(root, 'renders/clips/line-0-1-0-1-0-1.mp4'))]
  expect(first.light).toHaveLength(10)
  expect([last.light[0], last.light.at(-1)]).toEqual([first.light[0], first.light.at(-1)])
  for (const [i, v] of last.ground.entries()) expect(Math.abs(v - first.ground[i]!)).toBeLessThanOrEqual(4)
  expect(readFileSync(join(root, 'e2e-answers.json'), 'utf8')).not.toContain('"isError":true')
})

test('one finished clip is placed exactly as it is, however loud its voices are', async () => {
  const root = seededProject('place')
  saveProjectWorker(root, 'claude')
  const input = ['-f', 'lavfi', '-i', 'color=c=0x9a7a5a:s=854x480:r=24:d=4', '-f', 'lavfi', '-i', 'sine=f=300:d=4', '-af', 'volume=-20dB']
  const tagged = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709']
  execFileSync('ffmpeg', ['-v', 'error', ...input, '-pix_fmt', 'yuv420p', ...tagged, '-c:a', 'aac', join(root, 'done.mp4')])
  writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify([['place_real_video', { scene: 'reading', clips: ['done.mp4'] }]]))
  const { app, win } = await launch({ project: root })
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  await expect.poll(() => existsSync(join(root, 'e2e-answers.json')), { timeout: 60_000 }).toBe(true)
  await app.close()
  const placed = /renders\/[^ "]*\/real-\d+\.mp4/.exec(readFileSync(join(root, 'e2e-answers.json'), 'utf8'))
  expect(placed).not.toBeNull()
  expect(readFileSync(join(root, placed![0])).equals(readFileSync(join(root, 'done.mp4')))).toBe(true)
})

test('a finished clip that does not say how its colours are meant says it once it is placed', async () => {
  const root = seededProject('untagged')
  saveProjectWorker(root, 'claude')
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc=s=854x480:r=24:d=2',
    '-f',
    'lavfi',
    '-i',
    'sine=d=2',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    join(root, 'done.mp4'),
  ])
  const matrix = (file: string): string =>
    execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=color_space', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim()
  expect(matrix(join(root, 'done.mp4'))).toBe('unknown')
  writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify([['place_real_video', { scene: 'reading', clips: ['done.mp4'] }]]))
  const { app, win } = await launch({ project: root })
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  await expect.poll(() => existsSync(join(root, 'e2e-answers.json')), { timeout: 60_000 }).toBe(true)
  await app.close()
  const placed = /renders\/[^ "]*\/real-\d+\.mp4/.exec(readFileSync(join(root, 'e2e-answers.json'), 'utf8'))
  expect(placed).not.toBeNull()
  expect(matrix(join(root, placed![0]))).toBe('bt709')
  // Every picture and every sound of it, decoded, by its mark.
  const all = (file: string): string[] =>
    ['v', 'a'].flatMap((kind) =>
      execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', file, '-map', `0:${kind}`, '-f', 'framemd5', '-'], { encoding: 'utf8' }).match(/[0-9a-f]{32}/g)!,
    )
  expect(all(join(root, placed![0]))).toEqual(all(join(root, 'done.mp4')))
})

test('a clip placed without its own sound is silent, and the one before it keeps its own', async () => {
  const root = seededProject('quiet')
  saveProjectWorker(root, 'claude')
  const input = ['-f', 'lavfi', '-i', 'color=c=0x9a7a5a:s=854x480:r=24:d=4', '-f', 'lavfi', '-i', 'sine=f=300:d=4', '-af', 'volume=-20dB']
  execFileSync('ffmpeg', ['-v', 'error', ...input, '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(root, 'done.mp4')])
  const clips = [
    { file: 'done.mp4', to: 2 },
    { file: 'done.mp4', from: 2, silent: true },
  ]
  writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify([['place_real_video', { scene: 'reading', clips }]]))
  const { app, win } = await launch({ project: root })
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  await expect.poll(() => existsSync(join(root, 'e2e-answers.json')), { timeout: 60_000 }).toBe(true)
  await app.close()
  const placed = /renders\/[^ "]*\/real-\d+\.mp4/.exec(readFileSync(join(root, 'e2e-answers.json'), 'utf8'))
  expect(placed).not.toBeNull()
  const loudest = (from: number, to: number): number => {
    const filter = `atrim=${from}:${to},volumedetect`
    const { stderr } = spawnSync('ffmpeg', ['-nostdin', '-i', join(root, placed![0]), '-vn', '-af', filter, '-f', 'null', '-'], { encoding: 'utf8' })
    return Number(/max_volume: (-?[\d.]+) dB/.exec(stderr)![1])
  }
  expect(loudest(0.2, 1.8)).toBeGreaterThan(-45)
  expect(loudest(2.2, 3.8)).toBeLessThan(-80)
})
