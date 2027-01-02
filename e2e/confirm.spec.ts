import { execFileSync } from 'node:child_process'
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { appendChat, saveProjectWorker, saveRecords } from '../src/main/chat-log.js'
import { readingSample } from '../src/shared/samples/reading.js'
import { encodeWav } from '../src/shared/sound.js'
import { launch, seededProject } from './launch.js'
import { t } from './text.js'

// Stands in for the gateway: the models a film is made with, and a task that is done at once. Nothing leaves this computer.
const standInGateway = (app: ElectronApplication): Promise<void> =>
  app.evaluate(() => {
    const seen: string[] = []
    ;(globalThis as unknown as { submitted: string[] }).submitted = seen
    globalThis.fetch = async (url, init) => {
      const { pathname } = new URL(String(url))
      if (pathname === '/v1/models')
        return Response.json([
          { id: 'seedream-v5.5-edit', name: 'Picture', modality: 'image', pricing: { unit: 'per_image', price: 0.04 } },
          {
            id: 'seedance-2.5-text-to-video',
            name: 'Video',
            modality: 'video',
            pricing: { unit: 'per_second', price: 0.01 },
            input_schema: { type: 'object', properties: { images: {}, videos: {}, audios: {} } },
          },
          {
            id: 'kling-v4.5-preview-image-to-video',
            name: 'Frames',
            modality: 'video',
            pricing: { unit: 'per_second', price: 0.01 },
            input_schema: { type: 'object', properties: { image: {}, end_image: {} } },
          },
        ])
      if (pathname === '/v1/files') return Response.json({ url: 'https://files.test/up.png' })
      if (pathname === '/v1/tasks' && init?.method === 'POST') return Response.json({ id: `task-${seen.push(String(init.body))}` })
      if (pathname.startsWith('/v1/tasks/'))
        return Response.json({ status: 'succeeded', cost: 0.04, outputs: [{ type: 'file', url: 'https://files.test/a.png', content_type: 'image/png' }] })
      if (pathname === '/a.png')
        return new Response(
          Uint8Array.from(
            atob(
              'iVBORw0KGgoAAAANSUhEUgAAAeAAAAFoAQAAAACnTBWNAAAAWklEQVR42u3LMQ0AAAwDoPo33YrYt8BPehBZlmVZlmVZlmVZlmVZlmVZlmVZlmVZlmVZlmVZlmVZlmVZlmVZlmVZlmVZlmVZlmVZlmVZlmVZlmVZlmVZluX/eTQSEI13UiwzAAAAAElFTkSuQmCC',
            ),
            (c) => c.charCodeAt(0),
          ),
        )
      throw new Error(`no network in this case: ${String(url)}`)
    }
  })
const submitted = (app: ElectronApplication): Promise<string[]> => app.evaluate(() => (globalThis as unknown as { submitted: string[] }).submitted)

// Questions the filming agent asked before ForeLens was closed, still without an answer.
const askedBefore = (root: string, ...questions: string[]): void =>
  questions.forEach((question, i) =>
    appendChat(root, {
      id: `ask-${i}`,
      agentId: 'filming',
      from: 'filming',
      text: '',
      attachments: [],
      ask: { callId: `ask-${i}`, card: { questions: [{ header: 'Q', question, multiSelect: false, options: [{ label: 'Yes' }, { label: 'No' }] }] } },
      at: `2026-01-01T00:00:0${i}.000Z`,
    }),
  )

test('questions ForeLens was closed on wait until each is answered, and every answer reaches the agent', async () => {
  test.setTimeout(90_000)
  const root = seededProject()
  saveProjectWorker(root, 'claude')
  askedBefore(root, 'Harbour?', 'Street?')
  // A card of ForeLens's own review is put up anew when it is needed, so the one it was closed on is gone.
  appendChat(root, {
    id: 'ask-review',
    agentId: 'filming',
    from: 'filming',
    text: '',
    attachments: [],
    ask: {
      callId: 'ask-review',
      card: { renewed: true, questions: [{ header: 'Q', question: 'Good enough?', multiSelect: false, options: [{ label: 'Again' }] }] },
    },
    at: '2026-01-01T00:00:09.000Z',
  })
  const { app, win } = await launch({ project: root })
  await win.getByTestId('rail-filming').click()
  await expect(win.getByTestId('ask-place')).toHaveText('1 / 2')
  await expect(win.getByTestId('asked')).toHaveCount(2)
  // The mark stays whatever else is said, until every question is answered; the question stays above the message box.
  const mark = win.getByTestId('rail-filming').locator('.rail-asking')
  await expect(mark).toHaveText('?')
  const spending = join(root, '.forelens/spending.jsonl')
  const turns = (): number =>
    existsSync(spending)
      ? readFileSync(spending, 'utf8')
          .split('\n')
          .filter((line) => line.includes('"kind":"agent"')).length
      : 0
  await win.getByTestId('composer').fill(`${'line\n'.repeat(60)}Is it being made?`)
  await win.getByTestId('send').click()
  await expect.poll(turns, { timeout: 20_000 }).toBe(1)
  await expect(mark).toHaveText('?')
  const card = win.getByTestId('ask-card')
  await expect(card).toBeInViewport()
  await card.getByTestId('ask-next').click()
  await expect(card).toContainText('Street?')
  await card.getByTestId('ask-previous').click()
  await expect(card).toContainText('Harbour?')
  // One click answers and brings up the next question; a double click does not answer that one too.
  await card.getByRole('button', { name: 'Yes', exact: true }).dblclick()
  await expect(card).toContainText('Street?')
  await expect(win.getByTestId('asked').nth(0)).toContainText('Yes')
  await expect(win.getByTestId('asked').nth(1)).toContainText(t('ask.waiting'))
  await expect(win.getByText('→ Yes')).toBeVisible()
  await expect.poll(turns, { timeout: 20_000 }).toBe(2)

  await card.getByRole('button', { name: 'No', exact: true }).click()
  await expect(card).toHaveCount(0)
  await expect(win.getByText('→ No')).toBeVisible()
  await expect.poll(turns, { timeout: 20_000 }).toBe(3)
  await expect(mark.filter({ hasText: '?' })).toHaveCount(0)
  // Both answers are kept with their cards.
  const folder = join(root, '.forelens/agents')
  const log = readFileSync(
    join(
      folder,
      readdirSync(folder).find((f) => f.startsWith('filming') && f.endsWith('.jsonl'))!,
    ),
    'utf8',
  )
  expect(log.split('\n').filter((line) => line.includes('"answers"'))).toHaveLength(2)
  await app.close()
})

test('a generation is submitted once and at once, and a balance that is used up is said with where to add to it', async () => {
  const root = seededProject()
  const userData = mkdtempSync(join(tmpdir(), 'forelens-'))
  saveProjectWorker(root, 'claude')
  const { app, win } = await launch({ project: root, userData })
  await standInGateway(app)
  await app.evaluate(
    ({ safeStorage }, file) => process.getBuiltinModule('node:fs').writeFileSync(file, safeStorage.encryptString('test-key')),
    join(userData, 'gateway-key.bin'),
  )
  await win.getByTestId('rail-filming').click()
  const generate = async (title: string): Promise<void> => {
    writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify([['generate', { title, model: 'seedream-v5.5-edit', input: { prompt: title }, feelings: [] }]]))
    await win.getByTestId('composer').fill('go')
    await win.getByTestId('send').click()
  }
  await generate('Harbour')
  await expect(win.getByText(t('agent.backgroundDone', { title: 'Harbour' }))).toBeVisible({ timeout: 30_000 })
  await expect(win.getByTestId('ask-card')).toHaveCount(0)
  expect((await submitted(app)).map((body) => JSON.parse(body) as unknown)).toEqual([{ model: 'seedream-v5.5-edit', input: { prompt: 'Harbour' } }])
  expect(readdirSync(join(root, 'generated'))).toHaveLength(1)
  rmSync(join(root, 'e2e-calls.json'), { force: true })
  await expect(win.getByTestId('stop')).toHaveCount(0)

  await app.evaluate(() => {
    const usual = globalThis.fetch
    globalThis.fetch = async (url, init) =>
      String(url).endsWith('/v1/tasks') && init?.method === 'POST' ? Response.json({ error: 'balance' }, { status: 402 }) : usual(url, init)
  })
  await generate('Street')
  await expect(win.getByTestId('agent-panel')).toContainText(t('gen.noBalance', { url: 'https://token.orime.ai/billing' }), { timeout: 30_000 })
  await app.close()
})

test('pictures and videos are made without a question once every step before them is done, and the user finds them in the asset library', async () => {
  test.setTimeout(90_000)
  const root = seededProject()
  const userData = mkdtempSync(join(tmpdir(), 'forelens-'))
  saveProjectWorker(root, 'claude')
  // A film as its breakdown leaves it: one character with an actor, one place, no pictures.
  const scene = readdirSync(join(root, 'scenes'))[0]!.replace(/\.json$/, '')
  const file = join(root, '.forelens/records.json')
  const missing = (name: string, kind: string): unknown => ({
    id: `need-${name}`,
    kind,
    owner: null,
    name,
    label: `${name}: as written`,
    url: null,
    media: 'image',
    source: 'needed',
    step: 'awaiting_confirm',
    trial: false,
  })
  saveRecords(root, {
    scenes: [
      {
        id: scene,
        title: 'One',
        summary: '1. Wide',
        acting: [{ shot: 1, name: 'Mei', does: 'sits still', feels: 'calm' }],
        music: '',
        light: '',
        set: { id: 'attic', name: 'Attic' },
        lightCues: [],
      },
    ],
    script: {
      sections: [
        {
          sceneId: scene,
          blocks: [
            { type: 'character', text: 'Mei' },
            { type: 'dialogue', text: 'He promised.' },
          ],
        },
      ],
    },
    assets: [missing('Mei', 'reference'), missing('Attic', 'location')],
    agents: [
      {
        id: 'actor-mei',
        name: 'Mei',
        avatar: { kind: 'color', value: 'blue' },
        template: 'actor',
        description: '',
        boundEntityId: 'Mei',
        addedBy: 'director',
        skills: [],
      },
    ],
    tasks: [],
  })
  const { app, win } = await launch({ project: root, userData })
  await standInGateway(app)
  await app.evaluate(
    ({ safeStorage }, file) => process.getBuiltinModule('node:fs').writeFileSync(file, safeStorage.encryptString('test-key')),
    join(userData, 'gateway-key.bin'),
  )
  // Has an agent make these calls and gives back what each answered.
  const call = async (...calls: [string, unknown][]): Promise<string[]> => {
    await win.getByTestId('rail-filming').click()
    // A finished picture gives it a turn of its own first.
    await expect(win.getByTestId('stop')).toHaveCount(0)
    rmSync(join(root, 'e2e-answers.json'), { force: true })
    writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify(calls))
    await win.getByTestId('composer').fill('go')
    await win.getByTestId('send').click()
    await expect.poll(() => existsSync(join(root, 'e2e-answers.json')), { timeout: 30_000 }).toBe(true)
    await expect(win.getByTestId('stop')).toHaveCount(0)
    rmSync(join(root, 'e2e-calls.json'), { force: true })
    return (JSON.parse(readFileSync(join(root, 'e2e-answers.json'), 'utf8')) as { content: { text: string }[] }[]).map((r) => r.content[0]!.text)
  }
  const assets = (): { name?: string; step: string }[] =>
    existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { assets: { name?: string; step: string }[] }).assets : []
  const stepOf = (name: string): string[] => assets().flatMap((a) => (a.name === name ? [a.step] : []))
  const model = 'seedance-2.5-text-to-video'
  // No other model, no clip before its scene's white model was judged, and none that is not given it.
  const [other, notYet, unjudged, judged, recorded] = await call(
    ['generate', { title: 'Clip', model: 'wan-3.0-reference-to-video', input: { prompt: 'x' }, scenes: [scene], seconds: 4 }],
    ['generate', { title: 'Clip', model, input: { prompt: 'x' }, scenes: [scene], seconds: 4 }],
    ['record_video', { scene, kind: 'white' }],
    ['review_scene', { scene }],
    ['record_video', { scene, kind: 'white' }],
  )
  expect(unjudged).toContain('Nobody has judged yet')
  expect(judged).toContain('Nothing keeps scene reading from going on')
  // Mei's actor looked at how the cameras have her, in her own chat, and what she proposes waits for the director.
  expect(judged).toMatch(/- \[[0-9a-f]{6}\] Shot 1: nearer, so that my face is seen/)
  expect(existsSync(join(root, `renders/${scene}/own-1.jpg`))).toBe(true)
  await expect
    .poll(() => (existsSync(join(root, '.forelens/agents/actor-mei.jsonl')) ? readFileSync(join(root, '.forelens/agents/actor-mei.jsonl'), 'utf8') : ''))
    .toContain('Shot 1: nearer')
  expect(other).toContain('is none of them')
  const white = /renders\/\S+\/cut-white-[0-9a-f]{8}\.mp4/.exec(recorded!)![0]
  expect(notYet).toContain('Nobody has judged yet')
  const withWhite = (input: { prompt: string }): object => ({ ...input, prompt: `{{ref:videos:1}} ${input.prompt}`, videos: [white] })
  const video = (input: { prompt: string }): [string, unknown] => ['generate', { title: 'Clip', model, input: withWhite(input), scenes: [scene], seconds: 4 }]

  const [stills, noPictures, noScenes, blind] = await call(
    ['photograph_set', { scene }],
    video({ prompt: 'x' }),
    ['generate', { title: 'Clip', model, input: { prompt: 'x' }, seconds: 4 }],
    ['generate', { title: 'Clip', model, input: { prompt: 'x' }, scenes: [scene], seconds: 4 }],
  )
  expect(blind).toContain(`missing: ${white}`)
  expect(stills).toMatch(/set-1-[0-9a-f]{8}\.jpg/)
  expect(noPictures).toContain('There is no picture of: Mei, Attic')
  expect(noScenes).toContain('which scenes')
  for (const [still] of stills!.matchAll(/renders\/\S+\.jpg/g)) expect(readFileSync(join(root, still)).length).toBeGreaterThan(5000)

  await call([
    'generate',
    { title: 'Mei', model: 'seedream-v5.5-edit', input: { prompt: 'Mei, calm' }, shows: 'Mei', feelings: [{ name: 'Mei', words: 'calm' }] },
  ])
  await expect(win.getByText(t('agent.backgroundDone', { title: 'Mei' }))).toBeVisible()
  await expect.poll(() => stepOf('Mei')).toEqual(['verifying'])
  const [library, unseen] = await call(
    ['library', {}],
    ['generate', { title: 'Clip', model, input: withWhite({ prompt: 'x' }), scenes: [scene], not_seen: ['Attic'], seconds: 4 }],
  )
  expect(library).toMatch(/Mei \(character\): as written\n {2}- generated\/.*not in use/)
  expect(library).toMatch(/Attic \(place\).*\n {2}- no picture yet/)
  expect(unseen).toContain('No picture is in use yet of: Mei')

  await win.getByRole('button', { name: t('assets.title'), exact: true }).click()
  const tile = win.getByTestId('asset-library').locator('.library-card', { hasText: 'Mei' })
  await tile.click()
  await expect(win.getByTestId('file-dialog').locator('img')).toBeVisible()
  await win.keyboard.press('Escape')

  // With its picture in use and given, the clip can be made.
  const mei = `generated/${readdirSync(join(root, 'generated'))[0]!}`
  await call(['add_to_library', { file: mei, title: 'Mei', in_use: true }])
  await expect.poll(() => stepOf('Mei')).toEqual(['ready'])
  // A first frame generated by itself is turned down, until another picture is made from it.
  const frame = async (title: string, images: string[]): Promise<string> => {
    await call([
      'generate',
      { title, model: 'seedream-v5.5-edit', input: { prompt: images.map((_, i) => `{{ref:images:${i + 1}}}`).join(' '), images }, feelings: [] },
    ])
    await expect(win.getByText(t('agent.backgroundDone', { title }))).toBeVisible()
    return `generated/${readdirSync(join(root, 'generated')).find((f) => f.startsWith(`${title}-`))!}`
  }
  const first = await frame('Frame', [mei])
  const [lone] = await call([
    'generate',
    {
      title: 'Clip',
      model: 'kling-v4.5-preview-image-to-video',
      input: { prompt: 'x', image: first },
      scenes: [scene],
      not_seen: ['Attic'],
      without_white_model: 'From this frame, please',
      seconds: 4,
    },
  ])
  expect(lone).toContain(`${first} was generated by itself`)
  await frame('Second', [first])
  // And until it has been held against the white model of its shot.
  const fromFrame: [string, unknown] = [
    'generate',
    {
      title: 'Clip',
      model: 'kling-v4.5-preview-image-to-video',
      input: { prompt: 'Mei, calm', image: first },
      scenes: [scene],
      not_seen: ['Attic'],
      without_white_model: 'From this frame, please',
      feelings: [{ name: 'Mei', words: 'calm' }],
      seconds: 4,
    },
  ]
  const clip = white.replace('cut-white-', 'cut-white-0-12-')
  const name = clip.split('/').pop()!.replace('.mp4', '')
  const [notHeld, still, over, , , last, paired, empty, strange] = await call(
    fromFrame,
    ['photograph_shot', { scene, frame: 10 }],
    ['photograph_shot', { scene, frame: 10, over: first }],
    ['record_video', { scene, kind: 'white', from: 0, to: 12 }],
    ['photograph_shot', { scene, frame: 6, over: clip, at: 0.25 }],
    ['take_frame', { file: clip }],
    fromFrame,
    ['photograph_shot', { scene, frame: 10, without: ['mei'] }],
    ['photograph_shot', { scene, frame: 10, without: ['nobody'] }],
  )
  // Lin stays in it, so the name says so: without everyone it is another picture.
  expect(empty).toMatch(new RegExp(`renders/${scene}/cut-frame-10-[0-9a-f]{6}-empty\\.jpg`))
  expect(strange).toContain('has no nobody')
  expect(notHeld).toContain(`Not held against the white model yet: ${first}`)
  expect(still).toContain(`renders/${scene}/cut-frame-10.jpg`)
  expect(over).toContain('renders/compared/Frame-')
  expect(last).toContain(`renders/frames/${name}-last.jpg`)
  for (const file of [`renders/${scene}/cut-frame-10.jpg`, `renders/compared/${name}-0.25.jpg`, `renders/frames/${name}-last.jpg`])
    expect(readFileSync(join(root, file)).length).toBeGreaterThan(5000)
  // The white model at the left, the picture with its outlines at the right.
  const shape = (file: string): Promise<number> =>
    win.evaluate(
      async (data) => createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob()).then((p) => p.width / p.height),
      readFileSync(join(root, file)).toString('base64'),
    )
  expect(await shape(`renders/compared/${name}-0.25.jpg`)).toBeCloseTo(2 * (await shape(`renders/${scene}/cut-frame-10.jpg`)))
  expect(paired).toContain('is being generated')
  const mei1 = { ...withWhite({ prompt: 'Mei is {{ref:images:1}}, calm' }), images: [mei] }
  const [without, unfelt, offered] = await call(
    ['generate', { title: 'Clip', model, input: withWhite({ prompt: 'x' }), scenes: [scene], not_seen: ['Attic'], seconds: 4 }],
    ['generate', { title: 'Clip', model, input: mei1, scenes: [scene], not_seen: ['Attic'], feelings: [], seconds: 4 }],
    ['generate', { title: 'Clip', model, input: mei1, scenes: [scene], not_seen: ['Attic'], feelings: [{ name: 'Mei', words: 'calm' }], seconds: 4 }],
  )
  expect(unfelt).toContain('`feelings` leaves out: Mei')
  expect(without).toContain(`missing: Mei (${mei})`)
  expect(offered).not.toContain('missing')

  // A clip with her line in it waits for her voice, a stretch of a sound in the project that is hers in every clip.
  const spoken = (audios: string[]): [string, unknown] => [
    'generate',
    {
      title: 'Clip',
      model,
      input: {
        videos: [white],
        prompt: `{{ref:videos:1}} Mei is {{ref:images:1}} ${audios.map((_, i) => `{{ref:audios:${i + 1}}}`).join(' ')} and says calmly: "He promised."`,
        images: [mei],
        ...(audios.length > 0 ? { audios } : {}),
      },
      scenes: [scene],
      not_seen: ['Attic'],
      feelings: [{ name: 'Mei', words: 'says calmly' }],
      seconds: 4,
    },
  ]
  mkdirSync(join(root, 'audio'), { recursive: true })
  writeFileSync(
    join(root, 'audio/tone.wav'),
    encodeWav(
      new Float32Array(16_000 * 3).map((_, i) => Math.sin(i / 6) / 2),
      16_000,
    ),
  )
  const [voiceless, listed, taken] = await call(spoken([]), ['library', {}], ['take_sound', { file: 'audio/tone.wav', name: 'Mei: voice', from: 0.5, to: 2.5 }])
  expect(voiceless).toContain('There is no voice of: Mei')
  expect(listed).toContain('has lines in the script, no voice yet')
  const voice = /audio\/Mei-voice-\d+\.wav/.exec(taken!)![0]
  expect(readFileSync(join(root, voice)).length).toBe(44 + 16_000 * 2 * 2)
  await call(['add_to_library', { file: voice, title: 'Mei', shows: 'Mei', in_use: true }])
  await expect.poll(() => stepOf('Mei')).toEqual(['ready', 'ready'])
  await expect(win.getByTestId('asset-library').locator('.library-card', { hasText: t('asset.voice', { name: 'Mei' }) })).toBeVisible()
  const [mute, heard] = await call(spoken([]), spoken([voice]))
  expect(mute).toContain(`missing: Mei (${voice})`)
  expect(heard).toContain('is being generated')

  // What is said about the picture says in the chat which picture it was, and leads back to it.
  await tile.first().click()
  await win.getByTestId('image-say').fill('Shorter hair')
  await win.getByTestId('image-say').press('Enter')
  await win.keyboard.press('Escape')
  await expect(win.getByTestId('file-dialog')).toHaveCount(0)
  const source = win.getByTestId('message').filter({ hasText: 'Shorter hair' }).getByTestId('note-source')
  await expect(source).toContainText(t('annotation.onImage', { name: 'Mei' }))
  await source.click()
  await expect(win.getByTestId('file-dialog')).toBeVisible()
  await app.close()
})

test('the output of the filming agent lists what it made, the newest first, as soon as it is written', async () => {
  test.setTimeout(90_000)
  const root = seededProject()
  const userData = mkdtempSync(join(tmpdir(), 'forelens-'))
  saveProjectWorker(root, 'claude')
  const scene = readdirSync(join(root, 'scenes'))[0]!
  const { app, win } = await launch({ project: root, userData })
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('tab-output').click()
  // The sounds the sample came with are not its work.
  await expect(win.getByTestId('agent-panel')).toContainText(t('output.empty'))
  await win.getByTestId('tab-chat').click()
  writeFileSync(
    join(root, 'e2e-calls.json'),
    JSON.stringify([
      ['record_video', { scene, kind: 'white', from: 0, to: 12 }],
      ['record_video', { scene, kind: 'depth', from: 0, to: 12 }],
    ]),
  )
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  await win.getByTestId('tab-output').click()
  const rows = win.locator('.made-row')
  await expect(rows).toHaveCount(2, { timeout: 30_000 })
  await expect(rows.nth(0)).toContainText(t('made.depth'))
  await expect(win.getByTestId('tab-output')).toHaveText(`${t('agent.tab.output')}2`)
  await expect(rows.nth(1)).toContainText(t('made.white'))
  // Whatever it is called, each says that it is a video.
  await expect(rows.locator('.hint')).toHaveText([/./, /./].map(() => new RegExp(`^${t('made.video')}( ·|$)`)))
  // A file an agent wrote by itself is there too, and opens; a still it took to check its work is not.
  mkdirSync(join(root, 'generated'), { recursive: true })
  for (const file of ['renders/check.png', 'generated/poster.png'])
    writeFileSync(join(root, file), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
  await rows.filter({ hasText: 'poster' }).click()
  await expect(win.getByTestId('file-dialog').locator('img')).toBeVisible()
  await win.keyboard.press('Escape')
  await expect(rows).toHaveCount(3)
  await win.getByTestId('rail-director').click()
  await win.getByTestId('tab-output').click()
  await expect(rows).toHaveCount(0)
  await app.close()
})

for (const background of [false, true])
  test(`the plan the director writes${background ? ' in the background' : ''} is judged and then in the project, and one written in another shape is turned down`, async () => {
    const root = seededProject()
    saveProjectWorker(root, 'claude')
    const shot = { title: 'Wide', description: 'Mei at the table', acting: [{ name: 'Mei', does: 'sits still', feels: 'calm' }] }
    const scene = {
      title: 'Kitchen',
      place: 'Kitchen',
      states: [],
      comes: [{ name: 'cup', shot: 1, why: 'Mei brings it' }],
      goes: [],
      shots: [shot],
    }
    const calls = [{ ...scene, shots: [{ ...shot, acting: [{ who: 'Mei' }] }] }, { ...scene, goes: [{ name: 'lamp', shot: 1, why: 'it is sold' }] }, scene].map(
      (one) => [
        'write_plan',
        {
          plan: {
            style: 'ink',
            scenes: [one],
            characters: [{ name: 'Mei' }],
            places: [{ name: 'Kitchen', stands: [{ name: 'table' }, { name: 'chair', count: 2 }] }],
          },
        },
      ],
    )
    writeFileSync(
      join(root, 'e2e-calls.json'),
      JSON.stringify(
        background
          ? [
              ['next', calls],
              ['run_in_background', { title: 'Plan', brief: 'Write it' }],
            ]
          : calls,
      ),
    )
    const { app, win } = await launch({ project: root, userData: mkdtempSync(join(tmpdir(), 'forelens-')) })
    await win.getByTestId('rail-director').click()
    await win.getByTestId('composer').fill('go')
    await win.getByTestId('send').click()
    await expect
      .poll(() => (existsSync(join(root, 'e2e-answers.json')) ? (JSON.parse(readFileSync(join(root, 'e2e-answers.json'), 'utf8')) as unknown[]).length : 0), {
        timeout: 30_000,
      })
      .toBe(3)
    const [lost, uncounted, written] = (JSON.parse(readFileSync(join(root, 'e2e-answers.json'), 'utf8')) as { content: { text: string }[] }[]).map(
      (r) => r.content[0]!.text,
    )
    expect(lost).toContain('scenes[0].shots[0].acting')
    expect(uncounted).toContain('1 "lamp" go in shot 1, and 0 are there')
    expect(written).toContain('Nothing in it is open')
    expect(written).toContain('- Kitchen: No 2 table; No 3, 4 chair ×2; No 5 cup (Mei brings it)')
    await expect
      .poll(() => (existsSync(join(root, '.forelens/records.json')) ? readFileSync(join(root, '.forelens/records.json'), 'utf8') : ''))
      .toMatch(/"feels":\s*"calm"/)
    expect(JSON.parse(readFileSync(join(root, '.forelens/records.json'), 'utf8'))).toMatchObject({ look: { numbers: { length: 5 } } })
    await app.close()
  })

test('a picture ForeLens was closed on while it was being judged is judged when the project is opened again, and not made twice', async () => {
  const root = seededProject()
  const userData = mkdtempSync(join(tmpdir(), 'forelens-'))
  saveProjectWorker(root, 'claude')
  const first = await launch({ project: root, userData })
  await first.app.evaluate(
    ({ safeStorage }, file) => process.getBuiltinModule('node:fs').writeFileSync(file, safeStorage.encryptString('test-key')),
    join(userData, 'gateway-key.bin'),
  )
  await first.app.close()
  mkdirSync(join(root, 'generated'), { recursive: true })
  writeFileSync(
    join(root, 'generated/mei.png'),
    Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
  )
  appendFileSync(join(root, '.forelens/made-by.jsonl'), `${JSON.stringify({ file: 'generated/mei.png', by: 'filming' })}\n`)
  const waiting = join(root, '.forelens/generating.json')
  writeFileSync(
    waiting,
    JSON.stringify([
      {
        id: 'task_1',
        title: 'Mei',
        agentId: 'filming',
        shows: 'Mei',
        prompt: 'Mei, thirty, short hair',
        got: { report: 'It is there.', files: ['generated/mei.png'] },
      },
    ]),
  )
  const { app, win } = await launch({ project: root, userData })
  await win.getByTestId('rail-filming').click()
  await expect.poll(() => readFileSync(waiting, 'utf8'), { timeout: 30_000 }).toBe('[]')
  const reviews = readdirSync(join(root, '.forelens/reviews')).map(
    (f) => JSON.parse(readFileSync(join(root, '.forelens/reviews', f), 'utf8')) as { stage: string; title: string; by?: string },
  )
  // Once by somebody who did not make it, and once by the one who has what nobody plays.
  expect(reviews.map((r) => [r.stage, r.title, r.by ?? ''])).toEqual(
    expect.arrayContaining([
      ['cast', 'Mei', ''],
      ['cast', 'Mei', '@things'],
    ]),
  )
  expect(reviews).toHaveLength(2)
  // What nobody plays was told first by somebody who saw it small and by no name.
  expect(readdirSync(join(root, 'renders/looked'))).toEqual([expect.stringMatching(/^[0-9a-f]{8}\.jpg$/)])
  await app.close()
})

test('whoever judges a clip is shown which parts of it never change', async () => {
  const root = seededProject()
  const userData = mkdtempSync(join(tmpdir(), 'forelens-'))
  saveProjectWorker(root, 'claude')
  const first = await launch({ project: root, userData })
  await first.app.evaluate(
    ({ safeStorage }, file) => process.getBuiltinModule('node:fs').writeFileSync(file, safeStorage.encryptString('test-key')),
    join(userData, 'gateway-key.bin'),
  )
  await first.app.close()
  mkdirSync(join(root, 'generated'), { recursive: true })
  mkdirSync(join(root, 'renders'), { recursive: true })
  // Grey and still at the left, always moving at the right.
  const halves = [
    '-f',
    'lavfi',
    '-i',
    'color=c=gray:s=480x480:r=24:d=3',
    '-f',
    'lavfi',
    '-i',
    'mandelbrot=s=480x480:r=24',
    '-filter_complex',
    'hstack=shortest=1',
  ]
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', ...halves, '-pix_fmt', 'yuv420p', join(root, 'generated/rain.mp4')])
  appendFileSync(join(root, '.forelens/made-by.jsonl'), `${JSON.stringify({ file: 'generated/rain.mp4', by: 'filming' })}\n`)
  const waiting = join(root, '.forelens/generating.json')
  const got = { report: 'It is there.', files: ['generated/rain.mp4'] }
  writeFileSync(waiting, JSON.stringify([{ id: 'task_1', title: 'Rain', agentId: 'filming', prompt: 'rain on a window', got }]))
  const { app } = await launch({ project: root, userData })
  const still = (): string | undefined =>
    readdirSync(join(root, 'renders'), { recursive: true })
      .map(String)
      .find((f) => f.includes('-still-'))
  await expect.poll(still, { timeout: 30_000 }).toBeDefined()
  await app.close()
  const red = (x: number): boolean => {
    const rgb = execFileSync('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-i',
      join(root, 'renders', still()!),
      '-vf',
      `crop=2:2:${x}:240,scale=1:1`,
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      '-',
    ])
    return rgb[0]! - rgb[1]! > 60 && rgb[0]! - rgb[2]! > 60
  }
  expect([red(200), red(720)]).toEqual([true, false])
})

test('the task table the director writes stands in its tasks tab, changes with the next one, and is there again after a restart', async () => {
  const root = seededProject()
  const userData = mkdtempSync(join(tmpdir(), 'forelens-'))
  saveProjectWorker(root, 'claude')
  const { app, win } = await launch({ project: root, userData })
  const steps = win.getByTestId('step')
  const head = win.locator('.task-table-head')
  const records = join(root, '.forelens/records.json')
  const write = async (rows: object[], first: string): Promise<void> => {
    writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify([['task_table', { rows }]]))
    await win.getByTestId('tab-chat').click()
    await win.getByTestId('composer').fill('go')
    await win.getByTestId('send').click()
    await win.getByTestId('tab-tasks').click()
    await expect(win.getByTestId('task-table')).toBeVisible({ timeout: 30_000 })
    // Folded until the user opens it, and open from then on.
    if (rows.length === 2) {
      await expect(steps).toHaveCount(0)
      await head.click()
    }
    await expect(steps.first()).toContainText(first, { timeout: 30_000 })
    await expect(win.getByTestId('stop')).toHaveCount(0)
  }
  await win.getByTestId('rail-director').click()
  await win.getByTestId('tab-tasks').click()
  await expect(win.getByTestId('task-table')).toHaveCount(0)
  await write(
    [
      { title: 'Script', state: 'in_progress' },
      { title: 'Pictures', state: 'todo' },
    ],
    'Script',
  )
  await expect(steps).toHaveCount(2)
  await write(
    [
      { title: 'Story outline', state: 'done' },
      { title: 'Script', state: 'awaiting_user', shows: ['script'] },
      { title: 'Pictures', state: 'todo' },
    ],
    'Story outline',
  )
  await expect(steps).toHaveCount(3)
  await expect(steps.nth(1)).toContainText(t('task.status.awaiting_user'))
  // Said to be done, it is done once somebody who did not make it has looked.
  await expect(steps.nth(0)).toContainText(t('task.status.checked'))
  // The tab counts what the table does: two to go, one done.
  await expect(win.getByTestId('tab-tasks')).toHaveText(`${t('agent.tab.allTasks')}21`)
  // The message box and the cards above it stand in the chat only, where the row that waits leads; the table does not.
  await expect(win.getByTestId('composer')).toBeHidden()
  await expect(win.getByTestId('agree-card')).toBeHidden()
  await win.getByTestId('to-answer').click()
  await expect(win.getByTestId('composer')).toBeVisible()
  await expect(win.getByTestId('task-table')).toHaveCount(0)
  await expect(win.getByTestId('agree-card')).toContainText('Script')
  await win.getByTestId('tab-tasks').click()
  await head.click()
  await expect(steps).toHaveCount(0)
  await expect(win.getByTestId('task-table')).toContainText(t('table.progress', { done: 1, all: 3 }))
  await expect(win.getByTestId('task-table')).toContainText('Script')
  await head.click()
  await expect.poll(() => existsSync(records) && readFileSync(records, 'utf8')).toContain('Story outline')
  await app.close()

  // What somebody who did not make it found stands under the table, each round of it.
  mkdirSync(join(root, '.forelens/reviews'), { recursive: true })
  const round = { at: '2026-01-01T00:00:00.000Z', severe: 2, major: 1, minor: 0 }
  writeFileSync(
    join(root, '.forelens/reviews/plan-1.json'),
    JSON.stringify({
      stage: 'shots',
      title: 'Kitchen',
      rounds: 2,
      history: [round, { ...round, at: '2026-01-01T00:05:00.000Z', severe: 1 }],
      left: [
        { weight: 'severe', mend: 'Which way does Mei turn?' },
        { weight: 'major', mend: 'What does Mei feel?' },
      ],
      verdicts: {},
    }),
  )

  // And what the user pointed out in a chat, above it.
  const list = join(root, '.forelens/pointed-out.json')
  const points = ['The bag stands on the table or the floor; it never hangs in the air behind the chair.', 'There are two balls all through the scene.']
  writeFileSync(list, JSON.stringify({ read: [], points: points.map((must, i) => ({ id: `m${i}`, at: round.at, must })) }))

  const again = await launch({ project: root, userData })
  await again.win.getByTestId('rail-director').click()
  await again.win.getByTestId('tab-tasks').click()
  await expect(again.win.getByTestId('step')).toHaveCount(3)
  const pointed = again.win.getByTestId('points')
  await expect(pointed).toContainText(points[0]!)
  await pointed.scrollIntoViewIfNeeded()
  if (process.env['SHOT']) await again.win.screenshot({ path: process.env['SHOT'] })
  await pointed.getByTitle(t('points.forget')).first().click()
  await expect(pointed).not.toContainText(points[0]!)
  await expect(pointed).toContainText(points[1]!)
  await expect.poll(() => readFileSync(list, 'utf8')).not.toContain(points[0]!)
  const review = again.win.getByTestId('review')
  await expect(review).toContainText(`${t('review.stage.shots')} · Kitchen`)
  await expect(review).toContainText(t('review.in_progress', { count: 1 }))
  await expect(review).toContainText(t('review.noted', { count: 1 }))
  await expect(review.getByText('Which way does Mei turn?')).toBeVisible()
  await again.win.locator('.task-table-head').click()
  await again.win.getByTestId('rail-filming').click()
  await expect(again.win.getByTestId('task-table')).toHaveCount(0)
  await again.win.getByTestId('rail-director').click()
  await again.win.getByTestId('tab-tasks').click()
  await expect(again.win.getByTestId('task-table')).toBeVisible()
  await expect(again.win.getByTestId('step')).toHaveCount(0)
  await again.app.close()
})

test('the director takes an agent in and lets one go, the two the project started with stay, and a restart changes none of it', async () => {
  const root = seededProject()
  const userData = mkdtempSync(join(tmpdir(), 'forelens-'))
  saveProjectWorker(root, 'claude')
  const { app, win } = await launch({ project: root, userData })
  const change = async (args: object): Promise<string> => {
    rmSync(join(root, 'e2e-answers.json'), { force: true })
    writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify([['change_crew', args]]))
    await win.getByTestId('composer').fill('go')
    await win.getByTestId('send').click()
    await expect.poll(() => existsSync(join(root, 'e2e-answers.json')), { timeout: 30_000 }).toBe(true)
    await expect(win.getByTestId('stop')).toHaveCount(0)
    return readFileSync(join(root, 'e2e-answers.json'), 'utf8')
  }
  const rail = win.locator('.rail-agent')
  await win.getByTestId('rail-director').click()
  const before = await rail.count()
  await change({
    add: [
      { name: 'Second Unit', template: 'filming', responsibility: 'Scenes 6 to 10' },
      { name: 'Mei', template: 'actor', responsibility: 'Mei', plays: 'Mei' },
    ],
  })
  await expect(rail).toHaveCount(before + 2)
  await expect(rail.filter({ hasText: 'Second Unit' })).toHaveCount(1)
  // The user goes on talking with the director.
  await expect(win.getByTestId('rail-director')).toHaveClass(/\bon\b/)
  // In a list longer than the window both groups still have their heading.
  const heads = await win.locator('.rail-list').evaluate((list: HTMLElement) => {
    list.style.cssText = 'flex: none; height: 200px'
    const seen = [...list.querySelectorAll('.rail-group')].map((g) => [g.textContent, g.clientHeight > 10])
    list.style.cssText = ''
    return seen
  })
  expect(heads).toEqual([
    [t('rail.group.crew'), true],
    [t('rail.group.actors'), true],
  ])
  await change({ remove: ['Mei'] })
  await expect(rail).toHaveCount(before + 1)
  expect(await change({ remove: [t('template.filming')] })).toContain('cannot be removed')
  await expect(rail).toHaveCount(before + 1)
  const records = join(root, '.forelens/records.json')
  await expect.poll(() => existsSync(records) && readFileSync(records, 'utf8').replace(/\s/g, '')).toContain('"withoutActor":["Mei"]')
  await app.close()

  const again = await launch({ project: root, userData })
  await expect(again.win.locator('.rail-agent').filter({ hasText: 'Second Unit' })).toHaveCount(1)
  await expect(again.win.locator('.rail-agent')).toHaveCount(before + 1)
  await again.app.close()
})

test('what is going on stands first in the task list, and the director stops it and what waits when asked to', async () => {
  test.setTimeout(90_000)
  const root = seededProject()
  const userData = mkdtempSync(join(tmpdir(), 'forelens-'))
  saveProjectWorker(root, 'claude')
  const { app, win } = await launch({ project: root, userData })
  const director = async (calls: unknown[]): Promise<string> => {
    rmSync(join(root, 'e2e-answers.json'), { force: true })
    writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify(calls))
    await win.getByTestId('rail-director').click()
    await win.getByTestId('tab-chat').click()
    await win.getByTestId('composer').fill('go')
    await win.getByTestId('send').click()
    await expect.poll(() => existsSync(join(root, 'e2e-answers.json')), { timeout: 30_000 }).toBe(true)
    await expect(win.getByTestId('stop')).toHaveCount(0)
    return readFileSync(join(root, 'e2e-answers.json'), 'utf8')
  }
  // The filming agent's turn goes on until its question is answered, so what the director hands it waits.
  writeFileSync(
    join(root, 'e2e-calls.json'),
    JSON.stringify([['ask_user', { questions: [{ header: 'Q', question: 'Which?', multiSelect: false, options: [{ label: 'A' }, { label: 'B' }] }] }]]),
  )
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('composer').fill('Build the pier')
  await win.getByTestId('send').click()
  await expect(win.getByTestId('ask-card')).toBeVisible({ timeout: 30_000 })
  const agent = t('template.filming')
  await director([
    ['assign_task', { agent, title: 'Harbour', task: 'Light the harbour' }],
    ['assign_task', { agent, title: 'Street', task: 'Dress the street' }],
  ])

  await win.getByTestId('tab-tasks').click()
  const groups = win.locator('.task-group')
  await expect(groups.locator('h4')).toContainText([t('task.group.working'), t('task.group.done')])
  await expect(groups.first().locator('.task')).toContainText(['Build the pier', 'Light the harbour', 'Dress the street'])

  const records = join(root, '.forelens/records.json')
  await expect.poll(() => existsSync(records) && readFileSync(records, 'utf8')).toContain('Dress the street')
  const list = await director([['stop_work', {}]])
  const id = (what: string): string => new RegExp(`- (\\S+): [^\\n]*?${what}`).exec(list.replaceAll('\\n', '\n'))![1]!
  const ids = [id('Build the pier'), id('Dress the street')]
  expect(await director([['stop_work', { ids }]])).toContain('Say in `why`')
  await director([['stop_work', { ids, why: 'The harbour moves first' }]])
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('tab-chat').click()
  const stopped = t('agent.stoppedBy', { name: t('template.director'), why: 'The harbour moves first' })
  await expect(win.getByTestId('agent-panel')).toContainText(stopped)
  await win.getByTestId('rail-director').click()
  await win.getByTestId('tab-tasks').click()
  // The work left may be over by now too, and then the group of what is done is the only one.
  await expect(groups.last().locator('.task', { hasText: 'Build the pier' })).toContainText(t('task.status.stopped'))
  await expect(groups.last().locator('.task', { hasText: 'Dress the street' })).toContainText(t('task.status.stopped'))
  // What was stopped is no longer among what the director handed out.
  await expect(win.getByTestId('crew-open').filter({ hasText: 'Street' })).toHaveCount(0)
  await app.close()
})

test('what the user says to an agent at work reaches it in the same turn, and stopping it leaves nothing unsaid', async () => {
  const root = seededProject()
  const userData = mkdtempSync(join(tmpdir(), 'forelens-'))
  saveProjectWorker(root, 'claude')
  const { app, win } = await launch({ project: root, userData })
  const panel = win.getByTestId('agent-panel')
  const say = async (text: string): Promise<void> => {
    await win.getByTestId('composer').fill(text)
    await win.getByTestId('send').click()
  }
  const replies = panel.getByText('E2E_DIRECTOR_REPLY')
  await win.getByTestId('rail-filming').click()
  await expect(win.getByTestId('stop')).toHaveCount(0)
  // The agent waits for an answer, so its turn goes on until the user gives one or stops it.
  writeFileSync(
    join(root, 'e2e-calls.json'),
    JSON.stringify([
      [
        'ask_user',
        {
          questions: ['Which?', 'When?', 'Where?'].map((question) => ({
            header: 'Q',
            question,
            multiSelect: question === 'When?',
            options: [{ label: 'A' }, { label: 'B' }],
          })),
        },
      ],
    ]),
  )
  await say('go')
  const card = win.getByTestId('ask-card')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await say('and make it night')
  await expect(panel.getByTestId('message').last()).toContainText('and make it night')
  await expect(win.getByTestId('queue-tray')).toHaveCount(0)
  await expect(panel.getByTestId('unread')).toHaveCount(1)
  await card.getByRole('button', { name: 'A', exact: true }).click()
  await expect(card).toContainText('When?')
  await card.getByRole('button', { name: 'A', exact: true }).click()
  await card.getByRole('button', { name: 'B', exact: true }).click()
  await card.getByRole('textbox').fill('soon')
  await card.getByRole('textbox').press('Enter')
  await expect(card).toContainText('Where?')
  await card.getByTestId('ask-skip').click()
  await expect(card).toHaveCount(0)
  await expect(panel.getByTestId('asked')).toContainText([/→?A$/, /A · B · soon$/, new RegExp(`${t('ask.skipped')}$`)])
  await expect(panel.getByTestId('unread')).toHaveCount(0)
  await expect(panel.getByTestId('message').last()).toContainText('E2E_DIRECTOR_REPLY')
  await expect(win.getByTestId('stop')).toHaveCount(0)
  await expect(replies).toHaveCount(1)
  // The work has one end, below its last reply; the replies on the way to it have no time.
  await expect(panel.getByTestId('work-done')).toHaveCount(1)
  await expect(panel.getByTestId('message').last().getByTestId('work-done')).toHaveText(/\d+:\d+/)

  writeFileSync(
    join(root, 'e2e-calls.json'),
    JSON.stringify([['ask_user', { questions: [{ header: 'Q', question: 'Which?', multiSelect: false, options: [{ label: 'A' }, { label: 'B' }] }] }]]),
  )
  await say('again')
  await expect(card).toContainText('Which?')
  await say('rather this')
  await win.getByTestId('stop').click()
  await expect(panel).toContainText(t('agent.stopped'))
  // The turn ended before the agent read it, so it gets a turn of its own.
  await expect(replies).toHaveCount(2)
  await expect(win.getByTestId('stop')).toHaveCount(0)

  // The arrows go through what was said to this agent; what is being written, and an edit on the way, are kept.
  const box = win.getByTestId('composer')
  const press = async (key: string, text: string): Promise<void> => {
    await box.press(key)
    await expect(box).toHaveValue(text)
  }
  const toStart = (): Promise<void> => box.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 0))
  await box.fill('first line\nsecond line')
  await box.press('ArrowUp')
  await win.waitForTimeout(100)
  await expect(box).toHaveValue('first line\nsecond line')
  await toStart()
  await press('ArrowUp', 'rather this')
  await press('ArrowUp', 'again')
  await box.press('!')
  await toStart()
  await press('ArrowUp', 'and make it night')
  await press('ArrowUp', 'go')
  await press('ArrowUp', 'go')
  await box.press('ArrowDown')
  await press('ArrowDown', 'again!')
  await press('ArrowDown', 'rather this')
  await press('ArrowDown', 'first line\nsecond line')
  await press('ArrowUp', 'rather this')
  await win.getByTestId('rail-director').click()
  await expect(box).toHaveValue('first line\nsecond line')
  await box.fill('')
  await box.press('ArrowUp')
  await win.waitForTimeout(100)
  await expect(box).toHaveValue('')

  // A turn is over the moment it is stopped, also while ForeLens still looks whether the agent is there.
  await win.getByTestId('rail-filming').click()
  writeFileSync(join(userData, 'home', 'slow-check'), '')
  await say('stop me')
  const stop = win.getByTestId('stop')
  const look = (): Promise<string> => stop.evaluate((el) => getComputedStyle(el).backgroundColor)
  await box.hover()
  const still = await look()
  await stop.hover()
  await expect.poll(look).not.toBe(still)
  await stop.click()
  await expect(stop).toHaveCount(0, { timeout: 1000 })
  await expect(panel.getByTestId('message').last()).toContainText(t('agent.stopped'))
  rmSync(join(userData, 'home', 'slow-check'))
  await say('and on')
  await expect(replies).toHaveCount(3)
  await expect(stop).toHaveCount(0)
  await app.close()
})

test('what an agent writes after an earlier question was answered stands below the answer, which says that it waits', async () => {
  const root = seededProject()
  saveProjectWorker(root, 'claude')
  askedBefore(root, 'Harbour?')
  const { app, win } = await launch({ project: root })
  const panel = win.getByTestId('agent-panel')
  await win.getByTestId('rail-filming').click()
  const card = win.getByTestId('ask-card')
  await expect(card).toBeVisible({ timeout: 30_000 })

  writeFileSync(
    join(root, 'e2e-calls.json'),
    JSON.stringify([
      ['say', 'Before it.\n\n'],
      ['until', 'e2e-on'],
      ['say', 'After it.'],
      ['until', 'e2e-end'],
    ]),
  )
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  await expect(panel).toContainText('Before it.')
  await card.getByRole('button', { name: 'No', exact: true }).click()
  await expect(panel.getByTestId('unread')).toHaveText(t('chat.unreadTurn'))
  // That it is at work shows below the answer at once.
  await expect(panel.getByTestId('message').last()).toContainText(t('chat.thinkingNow'))
  writeFileSync(join(root, 'e2e-on'), '')
  await expect(panel.getByTestId('message').last()).toContainText('After it.')
  const order = (await panel.getByTestId('message').allInnerTexts()).join('\n')
  expect(order.indexOf('Before it.')).toBeLessThan(order.indexOf(t('chat.unreadTurn')))
  expect(order.indexOf(t('chat.unreadTurn'))).toBeLessThan(order.indexOf('After it.'))
  writeFileSync(join(root, 'e2e-end'), '')
  await expect(panel.getByTestId('unread')).toHaveCount(0)
  await app.close()
})

test('words of any film document take a note, which names the document and leads back to the words in their scene', async () => {
  const { win } = await launch()
  await win.getByTestId('rail-director').click()
  await win.getByTestId('tab-output').click()
  await win.getByTestId('paper-plan').click()
  // From a scene's title into its first line: two elements, so the words selected hold a line break.
  const section = win.locator('.paper-page section[data-scene="reading"]')
  const quote = (
    await section.evaluate((el) => {
      const [title, words] = [el.querySelector('h4')!.firstChild!, el.querySelector('dd')!.firstChild!]
      window.getSelection()!.setBaseAndExtent(title, 0, words, words.textContent!.length)
      return window.getSelection()!.toString()
    })
  ).trim()
  expect(quote).toContain('\n')
  // Whole paragraphs selected measure as wide as the page; the button stands by the words, all of it in sight.
  await section.evaluate((el) => window.getSelection()!.selectAllChildren(el))
  const button = win.getByTestId('selection-annotate')
  await expect(button).toBeInViewport({ ratio: 1 })
  const [at, page] = [await button.boundingBox(), await win.locator('.paper-page').boundingBox()]
  expect(at!.x + at!.width).toBeLessThan(page!.x + page!.width)
  await section.evaluate((el) => {
    const [title, words] = [el.querySelector('h4')!.firstChild!, el.querySelector('dd')!.firstChild!]
    window.getSelection()!.setBaseAndExtent(title, 0, words, words.textContent!.length)
  })
  await win.getByTestId('selection-annotate').click()
  // While the note is written, the box says all of what it is about, and the words stay marked in the text.
  const flat = (words: string): string => words.replace(/\s/g, '')
  const noting = (): Promise<string[]> => win.evaluate(() => [...(CSS.highlights.get('noting') ?? [])].map(String))
  await win.getByTestId('annotation-text').fill('Quieter here')
  expect(flat((await win.getByTestId('annotation-box').locator('.task-quote').textContent())!)).toBe(flat(quote))
  expect((await noting()).map(flat)).toEqual([flat(quote)])
  await win.getByTestId('annotation-send').click()
  await expect.poll(noting).toEqual([])
  const marked = (): Promise<string[]> =>
    win.evaluate(() =>
      [...(CSS.highlights.get('script-note') ?? [])].map((r) => (r as Range).startContainer.parentElement!.closest('section')!.dataset['scene']!),
    )
  await expect.poll(marked).toEqual(['reading'])

  // On the other documents it is not marked; from the chat the way back opens the plan again.
  await win.getByTestId('paper-tab-shots').click()
  await expect.poll(marked).toEqual([])
  await win
    .getByTestId('note-source')
    .filter({ hasText: t('paper.plan') })
    .click()
  await expect(win.getByTestId('paper-tab-plan')).toHaveClass('on')
  await expect.poll(marked).toEqual(['reading'])
})

test('an original the director writes stands in its place, and the rest of the film stays as it was', async () => {
  const root = seededProject()
  saveProjectWorker(root, 'claude')
  const scene = readdirSync(join(root, 'scenes'))[0]!.replace(/\.json$/, '')
  saveRecords(root, {
    scenes: [{ id: scene, title: 'One', summary: 'They meet.', music: '', light: '', set: null, lightCues: [] }],
    script: { sections: [{ sceneId: scene, blocks: [{ type: 'action', text: 'She stops.' }] }] },
    assets: [],
    agents: [],
    tasks: [],
  })
  const { app, win } = await launch({ project: root })
  await win.getByTestId('rail-director').click()
  const tell = async (story: string | null): Promise<string> => {
    const file = 'assets/originals/Noodles.txt'
    mkdirSync(join(root, 'assets/originals'), { recursive: true })
    if (story !== null) writeFileSync(join(root, file), story)
    rmSync(join(root, 'e2e-answers.json'), { force: true })
    writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify([['write_plan', { plan: { original: story === null ? 'assets/originals/Gone.txt' : file } }]]))
    await win.getByTestId('tab-chat').click()
    await win.getByTestId('composer').fill('Write the original')
    await win.getByTestId('send').click()
    await expect.poll(() => existsSync(join(root, 'e2e-answers.json')), { timeout: 30_000 }).toBe(true)
    await expect(win.getByTestId('stop')).toHaveCount(0)
    return readFileSync(join(root, 'e2e-answers.json'), 'utf8')
  }
  expect(await tell(null)).toContain('There is no file assets/originals/Gone.txt')
  expect(await tell('Snow fell.')).toContain('The original is in its place')
  await win.getByTestId('tab-output').click()
  await win.getByTestId('paper-original').click()
  await expect(win.getByTestId('original-text')).toHaveText('Snow fell.')
  await expect(win.locator('.paper-page h3')).toHaveText('Noodles')
  // Changed in its file, it shows the new words without being opened again.
  await tell('Snow fell all night.')
  await expect(win.getByTestId('original-text')).toHaveText('Snow fell all night.')
  await win.getByTestId('paper-tab-script').click()
  await expect(win.getByText('She stops.')).toBeVisible()
  await app.close()
})

test('the script, the plan and the shots are read and noted, never written in', async () => {
  const root = seededProject()
  saveProjectWorker(root, 'claude')
  const scene = readdirSync(join(root, 'scenes'))[0]!.replace(/\.json$/, '')
  saveRecords(root, {
    scenes: [
      { id: scene, title: 'One', summary: 'They meet.\n1. Wide: the hall\n2. Close: her hand', music: '', light: 'Morning sun', set: null, lightCues: [] },
    ],
    script: {
      sections: [
        {
          sceneId: scene,
          blocks: [
            { type: 'sceneHeading', text: 'INT. HALL - DAY' },
            { type: 'action', text: 'She stops.' },
          ],
        },
      ],
    },
    assets: [],
    agents: [],
    tasks: [],
  })
  const { win } = await launch({ project: root })
  await win.getByTestId('rail-director').click()
  await win.getByTestId('tab-output').click()
  await win.getByTestId('paper-plan').click()
  const page = win.getByTestId('script-view')
  for (const [paper, words] of [
    ['script', 'She stops.'],
    ['plan', 'Morning sun'],
    ['shots', 'Wide: the hall'],
  ] as const) {
    await win.getByTestId(`paper-tab-${paper}`).click()
    const line = page.getByText(words, { exact: true })
    await line.click({ clickCount: 3 })
    await win.keyboard.type('changed')
    await expect(line).toHaveText(words)
    await line.click({ clickCount: 3 })
    await expect(win.getByTestId('selection-annotate')).toBeVisible()
  }
})

test('the tasks and the output open on their newest, and once scrolled down an arrow leads back up', async () => {
  const root = seededProject()
  saveProjectWorker(root, 'claude')
  const scene = readdirSync(join(root, 'scenes'))[0]!.replace(/\.json$/, '')
  saveRecords(root, {
    scenes: [
      {
        id: scene,
        title: 'One',
        summary: '1. Wide',
        acting: [{ shot: 1, name: 'Mei', does: 'sits still', feels: 'calm' }],
        music: '',
        light: '',
        set: null,
        lightCues: [],
      },
    ],
    script: { sections: [] },
    assets: [],
    agents: [],
    tasks: Array.from({ length: 30 }, (_, i) => ({
      id: `t${i}`,
      source: 'delegation',
      assignedBy: 'director',
      agentId: 'filming',
      content: `Work ${i}`,
      status: 'done',
      undoable: false,
      seen: false,
      needsConfirm: false,
      createdAt: `2026-01-01T00:00:${10 + i}.000Z`,
      updatedAt: `2026-01-01T00:00:${10 + i}.000Z`,
    })),
  })
  const { win } = await launch({ project: root })
  await win.getByTestId('rail-filming').click()
  for (const words of ['First', 'Second']) {
    await win.getByTestId('composer').fill(`${words}\n${'line\n\n'.repeat(60)}`)
    await win.getByTestId('send').click()
  }
  const body = win.getByTestId('agent-body')
  const top = (): Promise<number> => body.evaluate((el) => el.scrollTop)
  await expect.poll(top).toBeGreaterThan(300)
  // Every message says when it was sent, below its bubble.
  const said = win.getByTestId('message').filter({ hasText: 'First' })
  await expect(said.getByTestId('message-time')).toHaveText(/\d+:\d+/)
  await expect(said.locator('.message-user').getByTestId('message-time')).toHaveCount(0)
  await win.getByTestId('tab-tasks').click()
  await expect(body.locator('.task')).toHaveCount(32)
  expect(await top()).toBe(0)
  await expect(body.getByTestId('task-time')).toHaveCount(32)
  await expect(win.getByTestId('to-top')).toHaveCount(0)
  await body.evaluate((el) => el.scrollTo(0, 900))
  // The button stands at the top, where it leads.
  expect((await win.getByTestId('to-top').boundingBox())!.y - (await body.boundingBox())!.y).toBeLessThan(60)
  const list = (await body.boundingBox())!
  const up = (await win.getByTestId('to-top').boundingBox())!
  expect(Math.abs(up.x + up.width / 2 - (list.x + list.width / 2))).toBeLessThan(12)
  // A time stands at the right edge, on the first line of its card.
  const card = (await body.locator('.task').nth(20).boundingBox())!
  const at = (await body.getByTestId('task-time').nth(20).boundingBox())!
  expect(card.x + card.width - at.x - at.width).toBeLessThan(24)
  expect(at.y - card.y).toBeLessThan(24)
  await win.getByTestId('to-top').click()
  await expect.poll(top).toBe(0)
  await expect(win.getByTestId('to-top')).toHaveCount(0)
  // The chat still opens at its end.
  await win.getByTestId('tab-chat').click()
  await expect.poll(top).toBeGreaterThan(300)
})

test('the director goes on by itself when it ends with work left, and work it handed out starts while its question waits', async () => {
  test.setTimeout(60_000)
  const root = seededProject()
  saveProjectWorker(root, 'claude')
  const { win } = await launch({ project: root })
  const table = ['task_table', { rows: [{ title: 'Pictures', state: 'todo' }] }]
  const go = async (calls: unknown[]): Promise<void> => {
    writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify(calls))
    await win.getByTestId('composer').fill('go')
    await win.getByTestId('send').click()
  }
  await win.getByTestId('rail-director').click()
  await go([table])
  const wentOn = win.getByTestId('message').filter({ hasText: t('agent.tableOpen', { count: 1 }) })
  await expect(wentOn).toHaveCount(1, { timeout: 30_000 })
  await expect(win.getByTestId('stop')).toHaveCount(0, { timeout: 30_000 })
  await expect(wentOn).toHaveCount(1)

  await go([
    ['assign_task', { agent: t('template.filming'), title: 'Harbour', task: 'Light the harbour' }],
    ['ask_user', { questions: [{ header: 'Q', question: 'Right?', multiSelect: false, options: [{ label: 'Yes' }, { label: 'No' }] }] }],
  ])
  await expect(win.getByTestId('ask-card')).toBeVisible({ timeout: 30_000 })
  await win.getByTestId('rail-filming').click()
  await expect(win.getByTestId('message').filter({ hasText: 'Light the harbour' })).toHaveCount(1)
})

test('a crew has one director: another cannot be added', async () => {
  const { win } = await launch({ project: seededProject() })
  await win.getByTestId('add-agent').click()
  await expect(win.getByTestId('template-filming')).toBeVisible()
  await expect(win.getByTestId('template-director')).toHaveCount(0)
})

test('files named in the chat open in ForeLens, where words, a moment and a point of them take a note', async () => {
  const root = seededProject()
  saveProjectWorker(root, 'claude')
  mkdirSync(join(root, 'notes'))
  writeFileSync(join(root, 'notes', 'plan one.md'), `# Plan\n\n${'Filler.\n\n'.repeat(80)}The harbour is **dark**.\n`)
  writeFileSync(
    join(root, 'notes', 'wide.png'),
    Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
  )
  const sound = `audio/${readdirSync(join(root, 'audio'))[0]!}`
  const text = `**第 1 场「早餐」**只差两项：[the plan](<${root}/notes/plan one.md:163>) · [the sound](${sound}) · [the picture](notes/wide.png) · [gone](notes/gone.png)`
  appendChat(root, { id: 'm1', agentId: 'director', from: 'director', text, attachments: [], at: '2026-01-01T00:00:00.000Z' })
  const { app, win } = await launch({ project: root })
  // Nothing may leave for another program.
  await app.evaluate(({ shell }) => {
    const left: string[] = []
    ;(globalThis as unknown as { left: string[] }).left = left
    shell.openPath = async (path) => (left.push(path), '')
    shell.showItemInFolder = (path) => void left.push(path)
  })
  await win.getByTestId('rail-director').click()
  const message = win.getByTestId('message').first()
  await expect(message.locator('strong')).toHaveText('第 1 场「早餐」')
  const dialog = win.getByTestId('file-dialog')
  const note = async (words: string): Promise<void> => {
    await win.getByTestId('annotation-text').fill(words)
    await win.getByTestId('annotation-send').click()
  }
  const wayBack = (words: string) => win.getByTestId('message').filter({ hasText: words }).getByTestId('note-source')

  // A text opens at the line the link names, and words of it take a note.
  await message.getByText('the plan').click()
  const words = dialog.getByText('The harbour is')
  await expect(words).toBeInViewport()
  await words.evaluate((el) => window.getSelection()!.selectAllChildren(el))
  await win.getByTestId('selection-annotate').click()
  await note('Not so dark')
  const marked = (): Promise<string[]> => win.evaluate(() => [...(CSS.highlights.get('script-note') ?? [])].map(String))
  await expect.poll(marked).toEqual(['The harbour is dark.'])
  await win.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect.poll(marked).toEqual([])
  await expect(wayBack('Not so dark')).toContainText('plan one.md')

  // A sound takes a note at the moment it stands at, and the way back returns to that moment.
  await message.getByText('the sound').click()
  const player = dialog.locator('audio')
  await player.evaluate(async (el: HTMLAudioElement) => {
    if (el.readyState < 1) await new Promise((done) => el.addEventListener('loadedmetadata', done))
    el.currentTime = 0.5
  })
  await expect(dialog.getByTestId('image-say')).toHaveAttribute('placeholder', t('file.sayAt', { seconds: '0.5' }))
  await dialog.getByTestId('image-say').fill('Softer here')
  await dialog.getByTestId('image-say').press('Enter')
  await expect(dialog.getByTestId('file-note')).toContainText('Softer here')
  // The notes stand beside the sound.
  const [sounds, notes] = [(await player.boundingBox())!, (await dialog.getByTestId('image-say').boundingBox())!]
  expect(notes.x).toBeGreaterThan(sounds.x + sounds.width)
  // What sends the words stands right below them.
  const send = (await dialog.getByTestId('file-send').boundingBox())!
  expect(send.y).toBeGreaterThan(notes.y + notes.height)
  expect(send.x + send.width).toBeCloseTo(notes.x + notes.width, 0)
  await win.keyboard.press('Escape')
  await wayBack('Softer here').click()
  await expect.poll(() => player.evaluate((el: HTMLAudioElement) => el.currentTime)).toBe(0.5)
  await win.keyboard.press('Escape')

  await message.getByText('the picture').click()
  // What is written on a picture can be a question as well.
  await expect(dialog.getByTestId('file-send')).toHaveText(t('annotation.send'))
  await dialog.getByTestId('picture-points').click()
  await expect(win.getByTestId('annotation-send')).toHaveText(t('annotation.send'))
  await note('Brighter')
  await expect(dialog.locator('.pin')).toHaveCount(1)
  await win.keyboard.press('Escape')

  await message.getByText('gone').click()
  await expect(message).toContainText(t('link.missing'))
  await expect(dialog).toHaveCount(0)
  expect(await app.evaluate(() => (globalThis as unknown as { left: string[] }).left)).toEqual([])
})

test('a page an agent wrote opens in ForeLens, takes notes on words, a picture and a moment of a video, and shows the next version', async () => {
  const root = seededProject()
  saveProjectWorker(root, 'claude')
  for (const folder of ['pages', 'generated']) mkdirSync(join(root, folder))
  copyFileSync('src/renderer/src/sample/media/reading-v1.mp4', join(root, 'generated', 'film.mp4'))
  copyFileSync('src/renderer/src/sample/media/reading-v2.mp4', join(root, 'generated', 'other film.mp4'))
  writeFileSync(
    join(root, 'generated', 'cup.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="teal"/></svg>',
  )
  const page = (words: string): void =>
    writeFileSync(
      join(root, 'pages', 'Which cup.html'),
      `<h1>Which cup</h1><p class="lead">${words}</p><img src="/generated/cup.svg"><video src="../generated/film.mp4" controls></video><audio src="/generated/tone.wav" controls></audio><video class="low" style="height: 90px" src="/generated/other%20film.mp4" controls></video><p><a href="/generated/other%20film.mp4">the other film</a></p><script>fetch('http://127.0.0.1:9/').catch(() => (document.title = 'no network'))</script>`,
    )
  // Two seconds of silence.
  const wav = Buffer.alloc(44 + 32_000)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + 32_000, 4)
  wav.write('WAVEfmt ', 8)
  for (const [at, value] of [
    [16, 16],
    [24, 8000],
    [28, 16_000],
    [40, 32_000],
  ] as const)
    wav.writeUInt32LE(value, at)
  for (const [at, value] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ] as const)
    wav.writeUInt16LE(value, at)
  wav.write('data', 36)
  writeFileSync(join(root, 'generated', 'tone.wav'), wav)
  page('Take the white cup.')
  appendChat(root, {
    id: 'm1',
    agentId: 'director',
    from: 'director',
    text: '[the page](<pages/Which cup.html>)',
    attachments: [],
    at: '2026-01-01T00:00:00.000Z',
  })
  const { win } = await launch({ project: root })
  await win.getByTestId('rail-director').click()
  await win.getByTestId('message').first().getByText('the page').click()
  const dialog = win.getByTestId('file-dialog')
  const inside = dialog.frameLocator('iframe')
  await expect(dialog).toContainText('Which cup')
  // It has the style of ForeLens and nothing of the network.
  await expect(inside.locator('.lead')).toHaveCSS('font-size', '17px')
  await expect.poll(() => inside.locator('html').evaluate(() => document.title)).toBe('no network')
  const note = async (words: string): Promise<void> => {
    await win.getByTestId('annotation-text').fill(words)
    await win.getByTestId('annotation-send').click()
  }
  // The first note makes the file, a moment after it shows.
  const records = join(root, '.forelens/records.json')
  const kept = (): unknown[] =>
    existsSync(records) ? (JSON.parse(readFileSync(records, 'utf8')) as { annotations: { on: unknown }[] }).annotations.map((a) => a.on) : []

  await inside.locator('.lead').evaluate((el) => getSelection()!.selectAllChildren(el))
  await win.getByTestId('selection-annotate').click()
  await note('Why the white one?')
  const marked = (): Promise<string[]> => inside.locator('html').evaluate(() => [...(CSS.highlights.get('forelens-note') ?? [])].map(String))
  await expect.poll(marked).toEqual(['Take the white cup.'])

  await expect.poll(() => inside.locator('img').evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(300)
  await inside.locator('img').click()
  await note('A chip here')
  await expect(dialog.locator('.pin')).toHaveCount(1)

  const film = inside.locator('video').first()
  await film.evaluate(async (el: HTMLVideoElement) => {
    if (el.readyState < 1) await new Promise((done) => el.addEventListener('loadedmetadata', done))
    el.currentTime = 1
    await new Promise((done) => el.addEventListener('seeked', done, { once: true }))
  })
  await film.scrollIntoViewIfNeeded()
  await film.click()
  await note('Slower')
  // Pointing at the picture does not start the film.
  expect(await film.evaluate((el: HTMLVideoElement) => el.paused)).toBe(true)
  await dialog.getByTestId('image-say').fill('Shorter, please')
  await dialog.getByTestId('image-say').press('Enter')
  await expect(dialog.getByTestId('file-note')).toHaveCount(3)
  const at = 'pages/Which cup.html'
  await expect
    .poll(kept)
    .toEqual(
      expect.arrayContaining([
        { kind: 'file', path: at, quote: 'Take the white cup.' },
        expect.objectContaining({ kind: 'file', path: 'generated/cup.svg', page: at }),
        expect.objectContaining({ kind: 'file', path: 'generated/film.mp4', page: at, seconds: 1 }),
        { kind: 'file', path: at },
      ]),
    )

  // A sound is all controls: a button beside it takes the note, at the moment it stands at. A low video has its controls
  // below its picture like any other, and is pointed at.
  const seconds = (file: string): unknown => kept().find((on) => (on as { path: string }).path === file)
  for (const [player, file] of [
    ['audio', 'generated/tone.wav'],
    ['video.low', 'generated/other film.mp4'],
  ] as const) {
    await inside.locator(player).evaluate(async (el: HTMLMediaElement) => {
      if (el.readyState < 1) await new Promise((done) => el.addEventListener('loadedmetadata', done))
      el.currentTime = 1
      await new Promise((done) => el.addEventListener('seeked', done, { once: true }))
    })
    if (player === 'audio') {
      await inside.locator(player).hover()
      await win.getByTestId('player-annotate').click()
    } else await inside.locator(player).click({ position: { x: 40, y: 80 } })
    await note('Softer')
    await expect.poll(() => seconds(file)).toEqual(expect.objectContaining({ page: at, seconds: 1 }))
  }
  await inside.locator('.lead').hover()
  await expect(win.getByTestId('player-annotate')).toHaveCount(0)
  await expect(dialog.getByTestId('file-note')).toHaveCount(5)

  // The agent writes it again: what is open shows it, and the notes stay.
  page('Take the blue cup.')
  await expect(inside.locator('.lead')).toHaveText('Take the blue cup.')
  await expect(dialog.getByTestId('file-note')).toHaveCount(5)
  await win.keyboard.press('Escape')
  await win.getByTestId('message').filter({ hasText: 'A chip here' }).getByTestId('note-source').click()
  await expect(inside.locator('.lead')).toHaveText('Take the blue cup.')
  await expect(dialog.locator('.pin')).toHaveCount(1)

  // A link in it opens in ForeLens too, and the agent's list has the page.
  await inside.getByText('the other film').click()
  await expect(dialog.locator('video')).toBeVisible()
  await expect(dialog.locator('iframe')).toHaveCount(0)
  // Esc goes back to the page, and from there out of it.
  await win.keyboard.press('Escape')
  await expect(inside.locator('.lead')).toHaveText('Take the blue cup.')
  await win.keyboard.press('Escape')
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('tab-output').click()
  await expect(win.getByTestId('made-files')).toContainText('Which cup')

  // The agent looks at the whole page before it links it, and hears what is missing on it.
  writeFileSync(join(root, 'pages', 'Lost.html'), '<img src="/generated/lost.png">')
  writeFileSync(
    join(root, 'e2e-calls.json'),
    JSON.stringify([
      ['photograph_page', { page: at }],
      ['photograph_page', { page: 'pages/Lost.html' }],
    ]),
  )
  await win.getByTestId('tab-chat').click()
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  await expect.poll(() => existsSync(join(root, 'e2e-answers.json')), { timeout: 30_000 }).toBe(true)
  const answers = readFileSync(join(root, 'e2e-answers.json'), 'utf8')
  expect(answers).toContain('.forelens/pages/Which cup.jpg')
  expect(answers).toContain('generated/lost.png')
  expect(existsSync(join(root, '.forelens/pages/Which cup.jpg'))).toBe(true)
})

test("links to ForeLens's own records open where the window shows them", async () => {
  const root = seededProject()
  saveProjectWorker(root, 'claude')
  mkdirSync(join(root, 'generated'))
  for (const name of ['last.png', 'first.png'])
    writeFileSync(
      join(root, 'generated', name),
      Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
    )
  const own = join(root, '.forelens')
  mkdirSync(own, { recursive: true })
  const spent = (n: number): string =>
    JSON.stringify({
      kind: 'generation',
      id: `g${n}`,
      at: `2026-01-01T00:${10 + n}:00.000Z`,
      agentId: 'filming',
      title: `Picture ${n}`,
      costUsd: 0.05,
      failed: false,
    })
  writeFileSync(
    join(own, 'spending.jsonl'),
    `${[JSON.stringify({ kind: 'agent', id: 'c', at: '2026-01-01T00:00:00.000Z', agentId: 'filming', program: 'codex', tokens: null }), ...Array.from({ length: 49 }, (_, i) => spent(i))].join('\n')}\n`,
  )
  writeFileSync(
    join(own, 'made-by.jsonl'),
    `${JSON.stringify({ file: 'generated/first.png', by: 'filming' })}\n${JSON.stringify({ file: 'generated/last.png', by: 'filming', from: ['generated/first.png'] })}\n`,
  )
  appendChat(root, {
    id: 'm1',
    agentId: 'director',
    from: 'director',
    text: `[the bill](${own}/spending.jsonl:4) · [the source](.forelens/made-by.jsonl:2) · [their chat](.forelens/agents/filming.jsonl:1)`,
    attachments: [],
    at: '2026-01-01T00:00:00.000Z',
  })
  const { app, win } = await launch({ project: root })
  await app.evaluate(({ shell }) => {
    const left: string[] = []
    ;(globalThis as unknown as { left: string[] }).left = left
    shell.openPath = async (path) => (left.push(path), '')
    shell.showItemInFolder = (path) => void left.push(path)
  })
  await win.getByTestId('rail-director').click()
  const message = win.getByTestId('message').first()
  await message.getByText('the bill').click()
  const named = win.getByTestId('spending-named')
  await expect(named).toContainText('Picture 2')
  await expect(named).toBeInViewport()
  await win.keyboard.press('Escape')
  await expect(named).toHaveCount(0)

  // The picture the line is about, with what it was made from beside it.
  await message.getByText('the source').click()
  const dialog = win.getByTestId('file-dialog')
  await expect(dialog.getByRole('heading')).toHaveText('last')
  await expect(dialog.getByTestId('file-send')).toBeInViewport({ ratio: 1 })
  await expect(dialog.getByTestId('made-from')).toBeHidden()
  await dialog.getByTestId('made-from-open').click()
  await dialog.getByTestId('made-from').getByText('first').click()
  await expect(dialog.getByRole('heading')).toContainText('first')
  await expect(dialog.getByTestId('made-from')).toHaveCount(0)
  // Back to the picture looked at before it, by the button and by Esc; from the first one Esc leaves.
  await dialog.getByTestId('dialog-back').click()
  await expect(dialog.getByRole('heading')).toHaveText('last')
  await expect(dialog.getByTestId('dialog-back')).toHaveCount(0)
  await dialog.getByTestId('made-from-open').click()
  await dialog.getByTestId('made-from').getByText('first').click()
  await expect(dialog.getByRole('heading')).toContainText('first')
  await win.keyboard.press('Escape')
  await expect(dialog.getByRole('heading')).toHaveText('last')
  await win.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  await message.getByText('their chat').click()
  await expect(win.locator('.agent-head')).toContainText(t('template.filming'))
  expect(await app.evaluate(() => (globalThis as unknown as { left: string[] }).left)).toEqual([])
})

test('a row of the task table that waits for the user is agreed to or sent back above the message box', async () => {
  test.setTimeout(60_000)
  const root = seededProject()
  saveProjectWorker(root, 'claude')
  mkdirSync(join(root, 'generated'))
  writeFileSync(
    join(root, 'generated', 'mei.png'),
    Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
  )
  const { win } = await launch({ project: root })
  const go = async (rows: object[]): Promise<string> => {
    rmSync(join(root, 'e2e-answers.json'), { force: true })
    writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify([['task_table', { rows }]]))
    await win.getByTestId('composer').fill('go')
    await win.getByTestId('send').click()
    await expect.poll(() => existsSync(join(root, 'e2e-answers.json')), { timeout: 30_000 }).toBe(true)
    await expect(win.getByTestId('stop')).toHaveCount(0)
    rmSync(join(root, 'e2e-calls.json'), { force: true })
    return readFileSync(join(root, 'e2e-answers.json'), 'utf8')
  }
  await win.getByTestId('rail-director').click()
  expect(await go([{ title: 'Pictures', state: 'awaiting_user', files: ['generated/no.png'] }])).toContain('no file generated/no.png')
  // A clip made from the white model is shown to the user once every shot of it was held against it.
  mkdirSync(join(root, '.forelens'), { recursive: true })
  writeFileSync(join(root, 'generated', 'clip-1.mp4'), 'clip')
  appendFileSync(
    join(root, '.forelens/made-by.jsonl'),
    `${JSON.stringify({ file: 'generated/clip-1.mp4', by: 'filming', from: ['renders/reading/cut-white-0a1b2c3d.mp4'] })}\n`,
  )
  const clip = [{ title: 'Clip', state: 'done', files: ['./generated/clip-1.mp4'] }]
  const { shots } = readingSample().cut
  expect(await go(clip)).toContain(`has not been held against its white model in ${shots.map((s) => s.shotId).join(', ')}`)
  mkdirSync(join(root, 'renders/compared'), { recursive: true })
  for (const s of shots) writeFileSync(join(root, `renders/compared/clip-1-${(s.startFrame ?? 0) / 24 + 0.1}.jpg`), 'picture')
  expect(await go(clip)).not.toContain('held against')
  // What is made never waits for the user; the words of the film do.
  expect(await go([{ title: 'Pictures', state: 'awaiting_user', files: ['generated/mei.png'] }])).toContain('does not wait for the user')
  // Nor does it wait without a way to what it is about.
  expect(await go([{ title: 'Sound', state: 'awaiting_user' }])).toContain('nothing to look at')
  writeFileSync(join(root, 'story.md'), 'She reads the letter.')
  await go([
    { title: 'Story', state: 'awaiting_user', files: ['story.md'] },
    { title: 'Sound', state: 'awaiting_user', shows: ['plan'] },
  ])
  await expect(win.getByTestId('rail-director').locator('.rail-asking')).toHaveText('?')
  // It stands in the chat, and what is being written there is kept behind another tab; one row at a time.
  const card = win.getByTestId('agree-card')
  await win.getByTestId('composer').fill('half a thought')
  await win.getByTestId('tab-output').click()
  await expect(card).toBeHidden()
  await win.getByTestId('tab-chat').click()
  await expect(win.getByTestId('composer')).toHaveValue('half a thought')
  await expect(card).toContainText('Story')
  await card.getByTestId('ask-next').click()
  await expect(card).toContainText('Sound')
  await expect(card.getByTestId('step-see-plan')).toBeVisible()
  await card.getByTestId('ask-previous').click()
  await card.locator('.file-chip').click()
  await expect(win.getByTestId('file-dialog')).toContainText('She reads the letter.')
  await win.keyboard.press('Escape')
  // A double click agrees to the one row.
  await card.getByTestId('step-agree').dblclick()
  await expect(win.getByTestId('message').filter({ hasText: t('table.agreed', { title: 'Story' }) })).toHaveCount(1)
  await expect(win.getByTestId('step-agree')).toHaveCount(1)
  await win.getByTestId('step-change').fill('Softer')
  await card.getByTestId('step-see-plan').click()
  await expect(win.getByTestId('paper-tab-plan')).toHaveClass('on')
  await win.getByTestId('step-change').press('Enter')
  await expect(win.getByTestId('message').filter({ hasText: t('table.toChange', { title: 'Sound', change: 'Softer' }) })).toHaveCount(1)
  await expect(win.getByTestId('step-agree')).toHaveCount(0)
  await expect(win.getByTestId('rail-director')).not.toContainText('?')
})

test('a video takes a note on a point of its picture, which goes out with that moment, and keeps its size and its bar however many notes there are', async () => {
  test.setTimeout(60_000)
  const root = seededProject()
  mkdirSync(join(root, 'renders'), { recursive: true })
  copyFileSync('src/renderer/src/sample/media/reading-v1.mp4', join(root, 'renders', 'film.mp4'))
  appendChat(root, { id: 'm1', agentId: 'director', from: 'director', text: '[the film](renders/film.mp4)', attachments: [], at: '2026-01-01T00:00:00.000Z' })
  const { app, win } = await launch({ project: root })
  await win.getByTestId('rail-director').click()
  await win.getByText('the film').click()
  const dialog = win.getByTestId('file-dialog')
  const player = dialog.locator('video')
  await expect.poll(() => player.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(2)
  const time = (): Promise<number> => player.evaluate((v: HTMLVideoElement) => v.currentTime)
  // The bar along the bottom of the player, which no picture covers.
  const wind = async (share: number): Promise<void> => {
    const all = (await player.boundingBox())!
    const picture = (await dialog.getByTestId('picture-points').boundingBox())!
    expect(all.y + all.height).toBeGreaterThan(picture.y + picture.height + 40)
    await win.mouse.click(all.x + all.width * share, all.y + all.height - 21)
  }
  const length = await player.evaluate((v: HTMLVideoElement) => v.duration)
  // The bar and its time stay while the video plays and the pointer rests, which is longer than the browser leaves them.
  await win.mouse.move(5, 5)
  await player.evaluate((v: HTMLVideoElement) => ((v.muted = v.loop = true), v.play()))
  await win.waitForTimeout(4000)
  const all = (await player.boundingBox())!
  const white = await app.evaluate(
    async ({ BrowserWindow }, rect) => {
      const dots = (await BrowserWindow.getAllWindows()[0]!.webContents.capturePage(rect)).toBitmap()
      return dots.filter((v, i) => i % 4 === 0 && v > 220).length
    },
    { x: Math.round(all.x), y: Math.round(all.y + all.height - 56), width: 160, height: 32 },
  )
  expect(white).toBeGreaterThan(50)
  await player.evaluate((v: HTMLVideoElement) => ((v.loop = false), v.pause()))
  await wind(0.5)
  await expect.poll(async () => Math.abs((await time()) / length - 0.5)).toBeLessThan(0.05)

  const points = dialog.getByTestId('picture-points')
  const picture = (await points.boundingBox())!
  await points.click({ position: { x: picture.width * 0.9, y: picture.height * 0.95 } })
  await win.getByTestId('annotation-text').fill('This hand is wrong')
  await win.getByTestId('annotation-send').click()
  await expect(dialog.locator('.pin')).toHaveCount(1)
  await expect(dialog.getByTestId('file-note')).toContainText('This hand is wrong')
  const saved = (): { on: { x: number; y: number; seconds: number } } | undefined => {
    const file = join(root, '.forelens/records.json')
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).annotations.at(-1) : undefined
  }
  await expect.poll(() => saved()?.on.x).toBeCloseTo(0.9, 1)
  expect(saved()!.on.y).toBeCloseTo(0.95, 1)
  expect(saved()!.on.seconds).toBeCloseTo(await time(), 0)

  for (const words of ['one', 'two', 'three', 'four', 'five', 'six']) {
    await dialog.getByTestId('image-say').fill(words)
    await dialog.getByTestId('image-say').press('Enter')
  }
  await expect(dialog.getByTestId('file-note')).toHaveCount(7)
  // Notes leave the picture as large as it was.
  expect(await points.boundingBox()).toEqual(picture)
  await expect(dialog.getByTestId('file-note').last()).toBeInViewport({ ratio: 0.9 })
  await wind(0.1)
  await expect.poll(async () => (await time()) / length).toBeLessThan(0.2)
  // The pin belongs to its own moment.
  await expect(dialog.locator('.pin')).toHaveCount(0)
  await win.keyboard.press('Escape')
  const message = win.getByTestId('message').filter({ hasText: 'This hand is wrong' })
  await expect(message.locator('.file-chip img')).toHaveCount(1)
})

test('the name of an agent at work moves, also while the agent is open and only its background work goes on', async () => {
  const root = seededProject()
  const { app, win } = await launch({ project: root })
  const name = win.getByTestId('rail-filming').locator('.rail-name')
  await app.evaluate(({ BrowserWindow }, event) => BrowserWindow.getAllWindows()[0]!.webContents.send('agent:event', event), {
    runId: 'job1',
    kind: 'background',
    projectId: root,
    agentId: 'filming',
    title: 'Build the set',
    state: 'started',
    report: '',
    reportTo: null,
  })
  for (const open of ['rail-filming', 'rail-director']) {
    await win.getByTestId(open).click()
    // The light runs behind letters that are see-through; a colour on them hides it.
    await expect(name).toHaveCSS('animation-name', 'shimmer')
    await expect(name).toHaveCSS('color', 'rgba(0, 0, 0, 0)')
  }
})

test('the user picks a style by its picture, on the card of the question and in the library', async () => {
  const root = seededProject()
  const userData = mkdtempSync(join(tmpdir(), 'forelens-'))
  saveProjectWorker(root, 'claude')
  const scene = readdirSync(join(root, 'scenes'))[0]!.replace(/\.json$/, '')
  saveRecords(root, {
    scenes: [{ id: scene, title: 'One', summary: '', music: '', light: '', set: null, lightCues: [] }],
    script: { sections: [] },
    assets: [],
    agents: [
      {
        id: 'actor-mei',
        name: 'Mei',
        avatar: { kind: 'color', value: 'blue' },
        template: 'actor',
        description: '',
        boundEntityId: 'Mei',
        addedBy: 'director',
        skills: [],
      },
    ],
    tasks: [],
  })
  const { app, win } = await launch({ project: root, userData })
  const styles = ['ink-wash', 'felt-puppet']
  writeFileSync(
    join(root, 'e2e-calls.json'),
    JSON.stringify([
      [
        'ask_user',
        {
          questions: [
            { header: 'Style', question: 'Which style?', multiSelect: false, options: styles.map((style) => ({ label: t(`style.${style}`), style })) },
          ],
        },
      ],
    ]),
  )
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  const card = win.getByTestId('ask-card')
  await expect(card.locator('.ask-pictured img')).toHaveCount(2, { timeout: 30_000 })
  await expect.poll(() => card.locator('img').evaluateAll((all) => all.every((img) => (img as HTMLImageElement).naturalWidth > 0))).toBe(true)
  await card.getByTestId('ask-styles').click()
  const dialog = win.getByTestId('styles-dialog')
  await dialog.getByTestId('style-cut-paper').click()
  await dialog.getByTestId('style-use').click()
  await expect(card).toHaveCount(0)
  await expect(win.getByTestId('asked')).toContainText(t('style.cut-paper'))

  await win.getByTestId('open-assets').click()
  await win.getByTestId('assets-kind-styles').click()
  // The user goes through them one by one: coming back from one, the list is where it was.
  const body = win.locator('.library-body')
  const top = (): Promise<number> => body.evaluate((el) => Math.round(el.scrollTop))
  const within = (card: Locator): Promise<number> => card.evaluate((el) => Math.round(el.getBoundingClientRect().top))
  // Where a card was when it was clicked: the list may still move while the click is on its way.
  await win.evaluate(() =>
    document.addEventListener(
      'click',
      (e) =>
        (document.body.dataset.clickedAt = String(Math.round(((e.target as Element).closest('.library-card') ?? document.body).getBoundingClientRect().top))),
      true,
    ),
  )
  for (const kind of ['style', 'shot', 'costume', 'hair']) {
    await win.getByTestId(`assets-kind-${kind}s`).click()
    const last = win.getByTestId(`${kind}-gallery`).locator('.library-card').last()
    await last.scrollIntoViewIfNeeded()
    expect(await top()).toBeGreaterThan(200)
    await last.click()
    const at = Number(await win.locator('body').getAttribute('data-clicked-at'))
    expect(await top()).toBe(0)
    await win.getByTestId(`${kind}-back`).click()
    await expect.poll(async () => Math.abs((await within(last)) - at)).toBeLessThanOrEqual(2)
  }
  await win.getByTestId('assets-kind-styles').click()
  await expect.poll(top).toBeGreaterThan(200)
  await win.getByTestId('style-ink-wash').click()
  await win.getByTestId('style-try').click()
  await expect(
    win
      .getByTestId('agent-panel')
      .getByTestId('message')
      .filter({ hasText: t('style.try.ask', { name: t('style.ink-wash') }) }),
  ).toHaveCount(1)
  // A costume is found by its name, and given to somebody of the film.
  await win.getByTestId('assets-kind-costumes').click()
  await win.getByTestId('costume-search').fill(t('costume.rc-qipao-teal'))
  await win.getByTestId('costume-sex').selectOption('woman')
  await win.getByTestId('costume-rc-qipao-teal').click()
  const who = 'Mei'
  await win.getByTestId('costume-who').selectOption(who)
  await win.getByTestId('costume-use').click()
  await expect(
    win
      .getByTestId('agent-panel')
      .getByTestId('message')
      .filter({ hasText: t('costume.use.ask', { who, name: t('costume.rc-qipao-teal') }) }),
  ).toHaveCount(1)
  await app.close()
})

test('the user picks another way to film a shot from pictures of their own scene, and an agent gets the camera of it', async () => {
  test.setTimeout(90_000)
  const root = seededProject()
  saveProjectWorker(root, 'claude')
  const { app, win } = await launch({ project: root })
  const block = win.locator('.timeline-block').filter({ has: win.getByTestId('retake-s2') })
  await block.hover()
  await win.getByTestId('retake-s2').click()
  await expect(win.getByTestId('shot-where')).toHaveValue('reading/s2')
  await expect(win.getByTestId('shot-over-shoulder').getByTestId('filmed')).toHaveCount(1, { timeout: 60_000 })
  await expect(win.getByTestId('shot-candle').getByTestId('filmed')).toHaveCount(0)
  await win.getByTestId('shot-over-shoulder').click()
  await expect(win.getByTestId('shot-filmed')).toBeVisible({ timeout: 30_000 })
  // What was drawn is still there when the user comes back to the list.
  await win.getByTestId('shot-back').click()
  expect(await win.getByTestId('shot-over-shoulder').getByTestId('filmed').count()).toBe(1)
  await win.getByTestId('shot-over-shoulder').click()
  await win.getByTestId('shot-use').click()
  await expect(
    win
      .getByTestId('agent-panel')
      .getByTestId('message')
      .filter({ hasText: t('shot.over-shoulder') }),
  ).toHaveCount(1)
  // The director answers first: its turn begins a moment after the message is there, and would take the calls below.
  await expect(win.getByTestId('agent-panel').getByText('E2E_DIRECTOR_REPLY')).toHaveCount(1, { timeout: 30_000 })
  await expect(win.getByTestId('stop')).toHaveCount(0, { timeout: 30_000 })

  writeFileSync(
    join(root, 'e2e-calls.json'),
    JSON.stringify([
      ['place_camera', { scene: 'reading', shot: 's2', as: 'over-shoulder' }],
      ['take_from_library', { id: 'rc-qipao-teal' }],
      ['take_from_library', { id: 'hime-cut' }],
    ]),
  )
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  await expect.poll(() => existsSync(join(root, 'renders/reading/s2-as-over-shoulder.jpg')), { timeout: 30_000 }).toBe(true)
  await expect
    .poll(() => ['costumes/rc-qipao-teal', 'hairstyles/hime-cut'].every((f) => existsSync(join(root, `assets/${f}.jpg`))), { timeout: 30_000 })
    .toBe(true)
  await app.close()
})

test('what was turned down three times is put to the user on a card, also by work in the background, which goes on with the answer', async () => {
  test.setTimeout(90_000)
  const root = seededProject()
  saveProjectWorker(root, 'claude')
  const scene = readdirSync(join(root, 'scenes'))[0]!.replace(/\.json$/, '')
  writeFileSync(join(root, 'e2e-severe'), '')
  const { app, win } = await launch({ project: root })
  const review = ['review_scene', { scene }]
  writeFileSync(
    join(root, 'e2e-calls.json'),
    JSON.stringify([
      ['next', [review, review, review]],
      ['run_in_background', { title: 'Look at the scene', brief: 'Have it looked at' }],
    ]),
  )
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  const card = win.getByTestId('ask-card')
  await expect(card).toContainText('The bag is another one', { timeout: 30_000 })
  // The turn that sent it off is over.
  await expect(win.getByTestId('stop')).toHaveCount(0)
  await expect(win.getByTestId('rail-filming').locator('.rail-asking')).toHaveText('?')
  await card.getByText(t('review.ask.goOn'), { exact: true }).click()
  await expect(win.getByText(t('agent.backgroundDone', { title: 'Look at the scene' }))).toBeVisible({ timeout: 30_000 })
  await expect(card).toHaveCount(0)
  const answers = (JSON.parse(readFileSync(join(root, 'e2e-answers.json'), 'utf8')) as { content: { text: string }[] }[]).map((r) => r.content[0]!.text)
  expect(answers[0]).toContain('one bag')
  expect(answers[2]).toContain('Nothing keeps')
  await app.close()
})

test('what was not over when ForeLens was closed goes on when the project is opened again: a turn, and work in the background', async () => {
  const root = seededProject()
  saveProjectWorker(root, 'claude')
  const at = new Date().toISOString()
  const task = {
    id: 't1',
    source: 'message',
    assignedBy: 'user',
    agentId: 'director',
    content: 'Hand out scene 2',
    status: 'in_progress',
    undoable: false,
    seen: false,
    needsConfirm: false,
    createdAt: at,
    updatedAt: at,
  }
  const scene = readdirSync(join(root, 'scenes'))[0]!.replace(/\.json$/, '')
  saveRecords(root, {
    scenes: [{ id: scene, title: 'One', summary: '', music: '', light: '', set: null, lightCues: [] }],
    script: { sections: [] },
    assets: [],
    agents: [],
    tasks: [task],
  })
  writeFileSync(
    join(root, '.forelens/jobs.json'),
    JSON.stringify([{ id: 'j1', agentId: 'filming', title: 'Build the kitchen', asked: 'Two chairs and a table' }]),
  )

  const { app, win } = await launch({ project: root })
  await win.getByTestId('rail-filming').click()
  await expect(win.getByText(t('agent.backgroundCut', { title: 'Build the kitchen' }))).toBeVisible()
  await win.screenshot({ path: test.info().outputPath('cut.png') })
  // Both agents took their work up by themselves.
  const spending = join(root, '.forelens/spending.jsonl')
  await expect
    .poll(() => (existsSync(spending) ? readFileSync(spending, 'utf8') : ''), { timeout: 20_000 })
    .toMatch(/"agentId":"director"[^]*"agentId":"filming"|"agentId":"filming"[^]*"agentId":"director"/)
  expect(JSON.parse(readFileSync(join(root, '.forelens/jobs.json'), 'utf8'))).toEqual([])
  await expect
    .poll(() => (JSON.parse(readFileSync(join(root, '.forelens/records.json'), 'utf8')) as { tasks: { status: string }[] }).tasks.map((k) => k.status))
    .toEqual(['done', 'done'])
  await app.close()
})

test('a finished scene nobody has played yet shows its own first picture, not the small one of the timeline', async () => {
  const { app, win } = await launch({ scene: 'reading' })
  await win.getByTestId('look-final').click()
  const video = win.getByTestId('final-video')
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1)
  await win.waitForTimeout(2000)
  await win.screenshot({ path: test.info().outputPath('first.png') })
  expect(await video.evaluate((v: HTMLVideoElement) => [v.poster, v.paused, v.currentTime])).toEqual(['', true, 0])
  await app.close()
})

test('a finished scene played on from the one before it begins at its first picture, loaded ahead', async () => {
  const { app, win } = await launch({ scene: 'receiving' })
  await win.getByTestId('look-final').click()
  await expect.poll(() => win.getByTestId('next-video').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1)
  const lanes = (await win.getByTestId('timeline-lanes').boundingBox())!
  await win.mouse.click(lanes.x + lanes.width * 0.9, lanes.y + 6)
  await win.evaluate(() => {
    const seen: [string, number, number][] = []
    Object.assign(window, { seen })
    setInterval(() => {
      const v = document.querySelector<HTMLVideoElement>('[data-testid="final-video"]')
      if (v) seen.push([v.src, v.currentTime, v.readyState])
    }, 30)
  })
  await win
    .getByRole('button', { name: t('timeline.continue') })
    .or(win.getByRole('button', { name: t('timeline.play') }))
    .first()
    .click()
  await expect(win.getByTestId('scene-reading')).toHaveClass(/ on/, { timeout: 15000 })
  await win.waitForTimeout(1000)
  const seen = await win.evaluate(() => (window as unknown as { seen: [string, number, number][] }).seen)
  const next = seen.filter(([src]) => src.includes('reading'))
  expect(next[0]![1]).toBeLessThan(0.3)
  expect(next[0]![2]).toBeGreaterThan(0)
  expect(next.at(-1)![1]).toBeGreaterThan(0.5)
  expect(next.at(-1)![1]).toBeLessThan(2)
  await expect(win.getByTestId('scene-reading')).toHaveClass(/ on/)
  await app.close()
})

// Whether the stage's drawing context was taken away.
const stageLost = (win: Page): Promise<boolean> =>
  win.locator('canvas.stage-canvas').evaluate((c) => (c as HTMLCanvasElement).getContext('webgl2')!.isContextLost())

test('the stage keeps its picture however many pictures the agents have taken, and gets it back when it is taken away', async () => {
  const root = seededProject()
  saveProjectWorker(root, 'claude')
  const { app, win } = await launch({ project: root })
  // The garbage collector never comes by: whatever is not given up is held.
  await win.evaluate(() => {
    const held: unknown[] = []
    const get = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, ...args: unknown[]) => RenderingContext | null
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      const context = get.apply(this, args)
      if (args[0] === 'webgl2') held.push(context)
      return context
    } as typeof HTMLCanvasElement.prototype.getContext
  })
  writeFileSync(
    join(root, 'e2e-calls.json'),
    JSON.stringify([
      ...Array.from({ length: 18 }, (_, i) => ['photograph_shot', { scene: 'reading', frame: i }]),
      ['record_video', { scene: 'reading', kind: 'white', from: 0, to: 6 }],
      ['photograph_set', { scene: 'reading' }],
    ]),
  )
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  await expect.poll(() => existsSync(join(root, 'e2e-answers.json')), { timeout: 60_000 }).toBe(true)
  expect(readdirSync(join(root, 'renders/reading')).filter((f) => f.includes('frame'))).toHaveLength(18)
  expect(await stageLost(win)).toBe(false)

  const stage = win.getByTestId('viewer')
  const before = await stage.screenshot()
  await win.evaluate(() => Array.from({ length: 17 }, () => document.createElement('canvas').getContext('webgl2')))
  await expect.poll(async () => !(await stageLost(win)) && (await stage.screenshot()).equals(before), { timeout: 15_000 }).toBe(true)
  await app.close()
})
