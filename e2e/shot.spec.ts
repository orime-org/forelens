import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { resolveSegments } from '../src/shared/edit-version.js'
import { readingSample } from '../src/shared/samples/reading.js'
import { saveProjectWorker } from '../src/main/chat-log.js'
import { launch, seededProject } from './launch.js'

const probe = (file: string): string =>
  execFileSync(
    'ffprobe',
    ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,width,height,r_frame_rate,nb_read_frames', '-of', 'csv=p=0', file],
    { encoding: 'utf8' },
  )
const loudness = (file: string, from: number): number =>
  Number(
    /max_volume: (-?[\d.]+|-inf)/
      .exec(execFileSync('sh', ['-c', `ffmpeg -hide_banner -ss ${from} -t 1 -i "${file}" -vn -af volumedetect -f null - 2>&1`], { encoding: 'utf8' }))?.[1]
      ?.replace('-inf', '-999') ?? NaN,
  )

const mainColour = (file: string): string => {
  const [r, , b] = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-i',
    file,
    '-vf',
    'crop=400:400:700:300,scale=1:1',
    '-frames:v',
    '1',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    '-',
  ])
  return r! > 128 && b! < 128 ? 'red' : b! > 128 && r! < 128 ? 'blue' : 'other'
}

// A title over the table of the scene, seen by the scene's own camera, with a line that grows by a CSS animation.
const TITLE = `<!doctype html><html><head><style>
body{margin:0;background:#101820;color:#fff;font:700 120px sans-serif;overflow:hidden}canvas{position:absolute;inset:0}
h1{position:absolute;left:120px;top:60px;margin:0;font-size:120px}
#line{position:absolute;left:120px;top:220px;height:12px;background:#ff0000;animation:grow 1s linear both}@keyframes grow{from{width:0}to{width:1000px}}
</style></head><body><h1></h1><div id="line"></div><script type="module">
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); document.body.prepend(r.domElement)
const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 3))
const table = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.75, 0.7, 4, 0.03).translate(0, 0.375, 0), new THREE.MeshStandardMaterial({ color: 0x00ff00 })); scene.add(table)
const camera = new THREE.PerspectiveCamera()
window.renderFrame = async (at) => {
  if (at.frame === 0) r.setSize(at.width, at.height)
  camera.fov = at.camera.fov; camera.aspect = at.width / at.height; camera.position.set(...at.camera.position); camera.lookAt(...at.camera.target); camera.updateProjectionMatrix()
  table.position.set(...at.things.table.position); table.quaternion.set(...at.things.table.quaternion)
  r.render(scene, camera)
  document.querySelector('h1').textContent = 'The Letter ' + at.frame
}
</script></body></html>`

const CLOCK = `<canvas id="c" width="1920" height="1080"></canvas><script>
const x = c.getContext('2d'); let late = 0; const loop = (t) => { late = t; requestAnimationFrame(loop) }; requestAnimationFrame(loop)
window.renderFrame = async () => { await new Promise((done) => requestAnimationFrame(done)); x.clearRect(0, 0, 1920, 1080)
  for (const [i, v] of [Date.now() % 1000, new Date().getMilliseconds(), performance.now(), late, Math.random() * 1000].entries()) x.fillRect(v, i * 200, 150, 150) }
</script>`

test("a shot picked on the storyboard to be made by code is drawn by the page an agent wrote, and joins the scene's real video", async () => {
  test.setTimeout(150_000)
  const root = seededProject()
  saveProjectWorker(root, 'claude')
  const { app, win } = await launch({ project: root })
  const sample = readingSample()
  const s3 = resolveSegments(sample.cut, sample.scene.lengthFrames).find((s) => s.shotId === 's3')!
  const frames = s3.endFrame - s3.startFrame

  await win.getByTestId('scene-film').click()
  await win.getByTestId('maker-reading/s3').selectOption('code')
  const shots = (): { shotId: string; madeBy?: string }[] =>
    (JSON.parse(readFileSync(join(root, 'scenes/reading/scene.json'), 'utf8')) as { editVersions: { shots: { shotId: string; madeBy?: string }[] }[] })
      .editVersions[0]!.shots
  await expect.poll(() => shots().find((s) => s.shotId === 's3')?.madeBy).toBe('code')
  await expect(win.getByTestId('maker-reading/s3')).toHaveValue('code')

  mkdirSync(join(root, 'shots'))
  // Another shot has had both of its targets.
  mkdirSync(join(root, '.forelens/targets/reading/s4'), { recursive: true })
  for (const n of [1, 2]) writeFileSync(join(root, `.forelens/targets/reading/s4/${n}.jpg`), '')
  const page = (name: string, html: string): string => (writeFileSync(join(root, 'shots', name), html), `shots/${name}`)
  // A clip that is red for its first 0.3 seconds and blue after, with a tone in its first 3 seconds, long enough to reach the second shot.
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=red:size=854x480:rate=24:duration=0.3[a];color=blue:size=854x480:rate=24:duration=6[b];[a][b]concat',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:duration=3:sample_rate=44100',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    join(root, 'shots/clip.mp4'),
  ])
  const line = sample.sounds.find((x) => x.id === 'lin-line')!.startFrame / 24
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=440:duration=25:sample_rate=48000`, join(root, 'shots/score.wav')])
  const render = (file: string, more: object = {}): [string, object] => ['render_shot', { scene: 'reading', shot: 's3', page: file, ...more }]
  writeFileSync(
    join(root, 'e2e-calls.json'),
    JSON.stringify([
      ['check_scene', { scene: 'reading' }],
      render(page('title.html', TITLE)),
      ['place_real_video', { scene: 'reading', clips: ['renders/reading/s3-code.mp4', 'shots/clip.mp4'] }],
      [
        'render_shot',
        {
          scene: 'reading',
          shot: 's4',
          page: page(
            'over.html',
            '<body style="margin:0"><video muted src="clip.mp4" style="width:100vw;height:100vh"></video><h1 style="position:absolute;left:100px;bottom:60px;color:#fff;font-size:90px">Words over a clip</h1></body>',
          ),
          sound: 'shots/clip.mp4',
        },
      ],
      render(page('still.html', '<h1>nothing moves</h1>')),
      render(page('broken.html', '<script>window.renderFrame = () => { missing() }</script>')),
      render(page('network.html', '<script>window.renderFrame = async () => { await fetch("https://example.com/") }</script>')),
      render('shots/none.html'),
      ['render_shot', { scene: 'reading', shot: 'nope', page: 'shots/still.html' }],
      render('shots/title.html', { at: [0, 0.5, 1, 99] }),
      // Of the clip only its last red and its first blue.
      [
        'place_real_video',
        {
          scene: 'reading',
          clips: [{ file: 'shots/clip.mp4', from: 0.2, to: 1.2 }, 'renders/reading/s3-code.mp4', { file: 'shots/clip.mp4', from: 2.5, to: 4.5 }],
        },
      ],
      ['place_real_video', { scene: 'reading', clips: [{ file: 'shots/clip.mp4', from: 7 }] }],
      [
        'place_real_video',
        {
          scene: 'reading',
          clips: ['renders/reading/s3-code.mp4', 'shots/clip.mp4'],
          sounds: [{ file: 'shots/clip.mp4', at: 0, volume: 0.5 }],
          own_sound: false,
        },
      ],
      // The same shot with other words for a quarter of a second, held against its last rendering.
      render('shots/title.html', { changes: { from: 0.25, to: 0.5 } }),
      render(page('mended.html', TITLE.replace("'The Letter '", "(at.frame >= 6 && at.frame < 12 ? 'Two Letters ' : 'The Letter ')")), {
        changes: { from: 0.25, to: 0.5 },
      }),
      render('shots/title.html', { changes: { from: 0.4, to: 0.6 } }),
      render(
        page(
          'note.html',
          '<h1 id="n"></h1><script>window.renderFrame = (at) => { n.textContent = at.frame < 12 ? "Three days later" : "He never came back" }</script>',
        ),
      ),
      // One that reads the clock, throws dice and runs a loop of its own; then one that adds up from frame to frame.
      render(page('clock.html', CLOCK)),
      render('shots/clock.html'),
      render(
        page(
          'sum.html',
          '<div id="d" style="position:absolute;width:300px;height:300px;background:red"></div><script>let x = 0; window.renderFrame = () => { d.style.left = (x += 9) + "px" }</script>',
        ),
      ),
      render('shots/title.html'),
      // Music goes down while the line of the scene is said; the clip under it stays as it is.
      ['place_real_video', { scene: 'reading', clips: Array(4).fill('shots/clip.mp4'), sounds: [{ file: 'shots/score.wav', music: true }], own_sound: false }],
      // Two lines in one place, a third that runs out at the right, and a shadow, which is the same words twice.
      [
        'render_shot',
        {
          scene: 'reading',
          shot: 's4',
          at: [0],
          page: page(
            'crowded.html',
            '<style>p{position:absolute;margin:0;font:80px sans-serif;white-space:nowrap}</style><p style="left:100px;top:100px">Copper pipe</p><p style="left:140px;top:120px">Steel tank</p><p style="left:1700px;top:600px">Pressure valve</p><p style="left:104px;top:804px">Shadow</p><p style="left:100px;top:800px">Shadow</p><p style="left:800px;top:300px;font-size:30px">Small print</p><p style="left:20px;top:400px">Too far left</p><p style="left:800px;top:400px;font-size:30px;transform:scale(3);transform-origin:0 0">Made large</p><script>window.renderFrame = () => {}</script>',
          ),
        },
      ],
      // Blurred by what moves while the shutter is open, which nothing does that goes by the number of the frame.
      render(
        page(
          'fast.html',
          '<div id="d" style="position:absolute;top:300px;width:300px;height:300px;background:red"></div><script>window.renderFrame = (at) => { d.style.left = at.seconds * 960 + "px" }</script>',
        ),
        { motion_blur: true },
      ),
      render(
        page(
          'steps.html',
          '<img src="/.forelens/targets/reading/s4/1.jpg"><div id="d" style="position:absolute;width:300px;height:300px;background:red"></div><script>window.renderFrame = (at) => { d.style.left = at.frame * 40 + "px" }</script>',
        ),
        { motion_blur: true },
      ),
      ['paint_target', { scene: 'reading', shot: 's4', page: 'shots/fast.html', second: 0, wanted: 'evening light' }],
      // The last rendering, which the one after the restart is held against.
      render('shots/title.html'),
    ]),
  )
  await win.getByTestId('scene-reading').click()
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  await expect.poll(() => existsSync(join(root, 'e2e-answers.json')), { timeout: 90_000 }).toBe(true)
  const answers = (JSON.parse(readFileSync(join(root, 'e2e-answers.json'), 'utf8')) as { isError?: boolean; content: { text: string }[] }[]).map(
    (a) => a?.content[0]?.text ?? '',
  )
  console.log(root, answers.slice(1).join('\n---\n'))

  expect(answers[0]).toContain('made by code: render_shot) frames')
  expect(answers[1]).toContain(`${frames} frames`)
  expect(probe(join(root, 'renders/reading/s3-code.mp4'))).toContain(`video,1920,1080,24/1,${frames}`)
  // The clips are as large as the largest, and the sound of the second starts where the second does.
  const real = join(root, /renders\/reading\/real-\d+\.mp4/.exec(answers[2]!)![0])
  expect(probe(real)).toContain('video,1920,1080')
  expect(loudness(real, 0)).toBeLessThan(-60)
  expect(loudness(real, frames / 24 + 0.5)).toBeGreaterThan(-30)
  expect(probe(join(root, 'renders/reading/s4-code.mp4'))).toContain('audio')
  // The clip behind the words is at the shot's time on every frame.
  expect([1, 3].map((n) => mainColour(join(root, `renders/reading/s4-code-${n}.jpg`)))).toEqual(['red', 'blue'])
  expect(answers[4]).toContain('nothing that moves')
  expect(answers[5]).toContain('missing is not defined')
  expect(answers[6]).toContain('Content Security Policy')
  expect(answers[7]).toContain('there is no page')
  expect(answers[8]).toContain('has no shot nope')
  // Chosen moments come on one sheet, three side by side, before anything is rendered.
  expect(answers[9]).toContain('renders/reading/s3-code-sheet.jpg: seconds 0.00, 0.50, 1.00, ')
  expect(probe(join(root, 'renders/reading/s3-code-sheet.jpg'))).toContain('video,1920,720')
  // A sound laid under it is heard from its own second on, half as loud, without the clips' own.
  const laid = join(root, /renders\/reading\/real-\d+\.mp4/.exec(answers[12]!)![0])
  expect(loudness(laid, 0.5) - loudness(join(root, 'shots/clip.mp4'), 0.5)).toBeCloseTo(-6, 0)
  expect(loudness(laid, 3.2)).toBeLessThan(-60)
  // Parts of clips: each is as long as asked, with its own stretch of the sound.
  const cut = join(root, /renders\/reading\/real-\d+\.mp4/.exec(answers[10]!)![0])
  const second = 1 + frames / 24
  expect(
    Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=duration', '-of', 'csv=p=0', cut]).toString()),
  ).toBeCloseTo(second + 2, 1)
  expect(loudness(cut, 0.5)).toBeGreaterThan(-30)
  expect(loudness(cut, second + 0.2)).toBeGreaterThan(-30)
  expect(loudness(cut, second + 1)).toBeLessThan(-60)
  expect(answers[11]).toContain('there is nothing of it from 7')
  expect(answers[13]).toContain('Another picture than in the last rendering: none.')
  expect(answers[14]).toContain('Another picture than in the last rendering: 0.25-0.50 s, no other.')
  expect(answers[15]).toContain('the video stays as it was: outside 0.4-0.6 s the page also draws another picture at 0.25-0.42 s')
  expect(answers[16]).toContain('gone before a viewer has found and read them: "Three days later" 0.5 s of 1.5')
  expect(answers[1]).not.toContain('came out otherwise')
  // Each is looked at by somebody else, and an error is told by the page's own lines.
  expect(answers.join('\n')).not.toContain('Nobody could look at it')
  expect(answers[5]).toMatch(/broken\.html:1:/)
  expect(answers[17]).not.toContain('came out otherwise')
  expect(answers[18]).toContain('Another picture than in the last rendering: none.')
  expect(answers[19]).toContain('came out otherwise: the page adds something up')
  const scored = join(root, /renders\/reading\/real-\d+\.mp4/.exec(answers[21]!)![0])
  expect(loudness(scored, 1)).toBeCloseTo(loudness(join(root, 'shots/score.wav'), 1), 0)
  expect(loudness(scored, 1) - loudness(scored, line + 0.5)).toBeGreaterThan(3)
  expect(answers[22]).toContain(
    'Words that are hard to read: "Copper pipe" and "Steel tank" lie over each other; "Pressure valve" runs out of the picture; "Small print" is too small to be read in passing; "Too far left" lies in the outer 5% of the picture. Give',
  )
  expect(answers[22]).not.toContain('Shadow')
  expect(answers[1]).not.toContain('Words that are hard to read')
  expect(answers[1]).not.toContain('For one frame only')
  expect(answers[23]).not.toContain('Nothing was blurred')
  expect(answers[24]).toContain('Nothing was blurred')
  // A target is no picture of the film.
  expect(answers[24]).toContain('targets/reading/s4/1.jpg could not be loaded')
  expect(answers[25]).toContain('has had its 2 targets')
  // The storyboard shows each shot at its own time of the finished video.
  await win.getByTestId('scene-film').click()
  const video = win.getByTestId('shot-reading/s2').locator('video')
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeCloseTo(sample.cut.shots.find((s) => s.shotId === 's2')!.startFrame / 24, 1)
  await app.close()
  // Started anew, it still draws the same pictures.
  rmSync(join(root, 'e2e-answers.json'))
  writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify([render('shots/title.html')]))
  const again = await launch({ project: root })
  await again.win.getByTestId('rail-filming').click()
  await again.win.getByTestId('composer').fill('go')
  await again.win.getByTestId('send').click()
  await expect.poll(() => existsSync(join(root, 'e2e-answers.json')), { timeout: 30_000 }).toBe(true)
  expect(readFileSync(join(root, 'e2e-answers.json'), 'utf8')).toContain('Another picture than in the last rendering: none.')
  await again.app.close()
})
