import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, resolve, sep } from 'node:path'

// Our model gateway: one key for every image, video and audio model. A task is submitted, then read until it ends;
// files go up as links, results come down as links (design: POST /v1/files, POST /v1/tasks, GET /v1/tasks/{id}).
export const GATEWAY = 'https://token.orime.ai'

const TYPES: Record<string, string> = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' }
const EXTENSIONS: Record<string, string> = { 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/mpeg': '.mp3' }

export interface GatewayModel {
  id: string
  name: string
  modality: string
  pricing?: { unit?: string; price?: number }
}

export async function listModels(): Promise<GatewayModel[]> {
  const r = await fetch(`${GATEWAY}/v1/models`)
  if (!r.ok) throw new Error(`gateway model list: ${r.status} ${await r.text()}`)
  const body = (await r.json()) as { data?: GatewayModel[] } | GatewayModel[]
  return Array.isArray(body) ? body : (body.data ?? [])
}

export const priceText = (m: GatewayModel | undefined): string => (m?.pricing?.price !== undefined ? `$${m.pricing.price.toFixed(3)} ${m.pricing.unit ?? ''}`.trim() : '?')

// A string in the input that names a file in the project folder goes up to the gateway and is replaced by its link.
async function uploadLocalFiles(root: string, key: string, value: unknown): Promise<unknown> {
  if (typeof value === 'string') {
    if (/^[a-z]+:/i.test(value)) return value
    const file = resolve(root, value)
    if (!file.startsWith(resolve(root) + sep) || !existsSync(file) || !statSync(file).isFile()) return value
    const bytes = readFileSync(file)
    const r = await fetch(`${GATEWAY}/v1/files`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'content-length': String(bytes.length) }, body: bytes })
    if (!r.ok) throw new Error(`uploading ${value}: ${r.status} ${await r.text()}`)
    return ((await r.json()) as { url: string }).url
  }
  if (Array.isArray(value)) return Promise.all(value.map((v) => uploadLocalFiles(root, key, v)))
  if (value && typeof value === 'object') return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await uploadLocalFiles(root, key, v)])))
  return value
}

export async function submitTask(root: string, key: string, model: string, input: unknown): Promise<string> {
  const body = JSON.stringify({ model, input: await uploadLocalFiles(root, key, input) })
  const r = await fetch(`${GATEWAY}/v1/tasks`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body })
  const text = await r.text()
  if (!r.ok) throw new Error(`the gateway refused the task (${r.status}): ${text}`)
  return (JSON.parse(text) as { id: string }).id
}

interface TaskState {
  status: 'queued' | 'running' | 'succeeded' | 'failed'
  outputs?: ({ type: 'file'; url: string; content_type?: string } | { type: 'value'; value: unknown })[]
  cost?: number
  error?: string | { message?: string }
}

const TASK_LIMIT_MS = 2 * 3600 * 1000
const POLL_MS = 15_000

// Reads the task until it ends and keeps its files in the project's generated/ folder; the report names them.
export async function waitForTask(root: string, key: string, id: string, title: string): Promise<string> {
  const end = Date.now() + TASK_LIMIT_MS
  for (;;) {
    const r = await fetch(`${GATEWAY}/v1/tasks/${id}`, { headers: { authorization: `Bearer ${key}` } })
    const task = (await r.json()) as TaskState
    if (task.status === 'failed') throw new Error(typeof task.error === 'string' ? task.error : (task.error?.message ?? 'the task failed'))
    if (task.status === 'succeeded') {
      const dir = join(root, 'generated')
      mkdirSync(dir, { recursive: true })
      const slug = title.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 40) || 'output'
      const lines: string[] = []
      let n = 0
      for (const out of task.outputs ?? []) {
        if (out.type === 'value') {
          lines.push(`value: ${JSON.stringify(out.value)}`)
          continue
        }
        const got = await fetch(out.url)
        const type = out.content_type ?? got.headers.get('content-type') ?? ''
        const name = `${slug}-${id.slice(-8)}-${n++}${EXTENSIONS[type.split(';')[0]!] ?? extname(new URL(out.url).pathname) ?? ''}`
        writeFileSync(join(dir, name), Buffer.from(await got.arrayBuffer()))
        lines.push(`generated/${name}`)
      }
      return `Task ${id} finished${task.cost !== undefined ? ` (cost $${task.cost})` : ''}. Files in the project folder:\n${lines.join('\n') || '(none)'}`
    }
    if (Date.now() > end) throw new Error(`task ${id} did not finish within two hours`)
    await new Promise((done) => setTimeout(done, POLL_MS))
  }
}
