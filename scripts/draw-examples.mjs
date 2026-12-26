// Draws the example pictures of a library that comes with ForeLens, one small picture for each id, with the model the
// film's pictures are made with. The ids named on the command line are drawn, or else those without a picture.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const GATEWAY = 'https://token.orime.ai'
const headers = { authorization: `Bearer ${process.env.ORIME_API_KEY}`, 'content-type': 'application/json' }
const call = async (path, body) => {
  const res = await fetch(GATEWAY + path, body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers })
  const answer = await res.json()
  if (!res.ok) throw new Error(JSON.stringify(answer).slice(0, 300))
  return answer
}

async function draw(id, prompt, out, width) {
  let task = await call('/v1/tasks', { model: 'seedream-v5.5-text-to-image', input: { prompt, aspect_ratio: '16:9', resolution: '1k' } })
  while (!['succeeded', 'failed'].includes(task.status)) {
    await new Promise((r) => setTimeout(r, 4000))
    task = await call(`/v1/tasks/${task.id}`)
  }
  const file = task.outputs?.find((o) => o.type === 'file')
  if (!file) throw new Error(JSON.stringify(task.error))
  const whole = join(out, `${id}.tmp`)
  writeFileSync(whole, Buffer.from(await (await fetch(file.url)).arrayBuffer()))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', whole, '-vf', `scale=${width}:-2`, '-q:v', '5', join(out, `${id}.jpg`)])
  rmSync(whole)
  console.log(id, task.cost)
}

export async function drawAll({ out, ids, promptOf, width }) {
  mkdirSync(out, { recursive: true })
  const asked = process.argv.slice(2)
  const queue = ids.filter((id) => (asked.length > 0 ? asked.includes(id) : !existsSync(join(out, `${id}.jpg`))))
  await Promise.all(Array.from({ length: 12 }, async () => {
    for (let id = queue.shift(); id; id = queue.shift()) await draw(id, promptOf(id), out, width).catch((error) => console.error(id, error.message))
  }))
}
