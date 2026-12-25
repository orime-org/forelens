// Draws the example picture of each built-in style, the same moment in all of them, with the model the film's pictures
// are made with. Run it again for the styles whose words changed:
//   node --env-file=.env scripts/draw-styles.mjs [style ids; none draws those without a picture]
// It needs ffmpeg and costs one small picture for each style.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { FILM_STYLES } from '../src/shared/film-styles.ts'

const GATEWAY = 'https://token.orime.ai'
const OUT = resolve(import.meta.dirname, '../src/renderer/src/assets/styles')
const MOMENT = 'What is seen, close: a young woman with short black hair in a red coat sits at a small table by a window, both hands round a cup, and looks with a small quiet smile at an orange cat that sits on the table and looks back at her. She is seen from the waist up at the left, her face large and turned three quarters to us, the cat at the right; through the window between them a street with houses and a tree. The style above decides everything else: what the clothes, the room and the street are like, how faces are drawn, the hour, the weather, the light and all colours.'
// Where the moment as it is would go against the style.
const OWN = {
  ...Object.fromEntries(['black-and-white-noir', 'silent-film', 'rubber-hose-cartoon', 'charcoal', 'woodcut'].map((id) => [id, (moment) => moment.replace('red coat', 'dark coat').replace('orange cat', 'striped cat')])),
  'lamp-silhouette': (moment) => moment.replace('red coat', 'long coat').replace('orange cat', 'cat').replace('her face large and turned three quarters to us', 'her face in profile'),
  'giants-in-daylight': (moment) => moment.replace(/an orange cat that sits.*?looks back at her\./, 'an orange cat as big as a house that lies in the street outside and looks in at her; its head alone fills the window.').replace('the cat at the right; through the window between them a street with houses and a tree', 'the window with the cat at the right; behind the cat the roofs of houses, lower than its back'),
}
const headers = { authorization: `Bearer ${process.env.ORIME_API_KEY}`, 'content-type': 'application/json' }
const call = async (path, body) => {
  const res = await fetch(GATEWAY + path, body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers })
  const answer = await res.json()
  if (!res.ok) throw new Error(JSON.stringify(answer).slice(0, 300))
  return answer
}

async function draw({ id, look }) {
  const moment = OWN[id]?.(MOMENT) ?? MOMENT
  let task = await call('/v1/tasks', { model: 'seedream-v5.5-text-to-image', input: { prompt: `${look}\n\n${moment}\n\nOne single picture, no text, no signature, no frame.`, aspect_ratio: '16:9', resolution: '1k' } })
  while (!['succeeded', 'failed'].includes(task.status)) {
    await new Promise((r) => setTimeout(r, 4000))
    task = await call(`/v1/tasks/${task.id}`)
  }
  const file = task.outputs?.find((o) => o.type === 'file')
  if (!file) throw new Error(JSON.stringify(task.error))
  const whole = join(OUT, `${id}.tmp`)
  writeFileSync(whole, Buffer.from(await (await fetch(file.url)).arrayBuffer()))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', whole, '-vf', 'scale=960:-2', '-q:v', '5', join(OUT, `${id}.jpg`)])
  rmSync(whole)
  console.log(id, task.cost)
}

mkdirSync(OUT, { recursive: true })
const asked = process.argv.slice(2)
const queue = FILM_STYLES.filter((s) => (asked.length > 0 ? asked.includes(s.id) : !existsSync(join(OUT, `${s.id}.jpg`))))
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let s = queue.shift(); s; s = queue.shift()) await draw(s).catch((error) => console.error(s.id, error.message))
}))
