import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { dirname, extname, join, relative, resolve, sep } from 'node:path'
import { ReportToSchema } from '../shared/workspace/records.js'
import { sampleOf } from './made-by.js'
import { recordSpending } from './spending.js'

// Our model gateway: one key for every image, video and audio model. A task is submitted, then read until it ends;
// files go up as links, results come down as links (design: POST /v1/files, POST /v1/tasks, GET /v1/tasks/{id}).
export const GATEWAY = 'https://token.orime.ai'

const TYPES: Record<string, string> = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' }
const EXTENSIONS: Record<string, string> = { 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/mpeg': '.mp3' }

export interface GatewayModel {
  id: string
  name: string
  modality: string
  // `price` is the cheapest tier's; a tier says which resolution, sound or options it is the price of.
  pricing?: { unit?: string; price?: number; tiers?: { price: number; resolution?: string; audio?: unknown; options?: Record<string, unknown> }[] }
  input_schema?: { properties?: Record<string, { default?: unknown }> }
}

export async function listModels(): Promise<GatewayModel[]> {
  const r = await fetch(`${GATEWAY}/v1/models`)
  if (!r.ok) throw new Error(`gateway model list: ${r.status} ${await r.text()}`)
  const body = (await r.json()) as { data?: GatewayModel[] } | GatewayModel[]
  return Array.isArray(body) ? body : (body.data ?? [])
}

export const usd = (price: number): string => (price > 0 && price < 0.001 ? price.toPrecision(2) : price.toFixed(3))

// A model's prices as an agent reads them, every tier with what it is for.
export function priceText(m: GatewayModel | undefined): string {
  const { price, unit, tiers = [] } = m?.pricing ?? {}
  if (price === undefined) return '?'
  const tier = (x: (typeof tiers)[number]): string => [x.resolution, ...(x.audio === undefined ? [] : [`audio ${String(x.audio)}`]), ...Object.entries(x.options ?? {}).map(([k, v]) => `${k} ${String(v)}`)].filter(Boolean).join(' ') || 'other'
  return `${tiers.length > 0 ? tiers.map((x) => `${tier(x)} $${usd(x.price)}`).join(', ') : `$${usd(price)}`} ${unit ?? ''}`.trim()
}

// What one unit costs with this input, and the resolution it is for: the tier the input asks for, a parameter left out
// counting as the model's default. When the input does not settle it, the dearest tier it could be.
export function priceOf(m: GatewayModel, input: Record<string, unknown>): { price: number; resolution?: string } | null {
  if (m.pricing?.price === undefined) return null
  const asked = (name: string): string | undefined => {
    const v = input[name] ?? m.input_schema?.properties?.[name]?.default
    return v === undefined || v === null || v === '' ? undefined : String(v).toLowerCase()
  }
  const resolution = asked('resolution')
  const fits = (name: string, v: unknown): boolean => v === undefined || asked(name) === undefined || asked(name) === String(v).toLowerCase()
  const open = (m.pricing.tiers ?? []).filter((x) => fits('resolution', x.resolution) && fits('audio', x.audio) && Object.entries(x.options ?? {}).every(([k, v]) => fits(k, v)))
  // A tier without a resolution is the price of the resolutions no other tier names.
  const named = resolution === undefined ? [] : open.filter((x) => x.resolution !== undefined)
  const prices = (named.length > 0 ? named : open).map((x) => x.price)
  return { price: prices.length > 0 ? Math.max(...prices) : m.pricing.price, ...(resolution === undefined ? {} : { resolution }) }
}

// Whoever makes the picture fetches these files over the internet and gives up on a slow one. Half of what was made from
// a picture of 6 MB failed that way, and nothing made from small ones. As a JPEG of the same size in pixels it is a
// tenth of that; one with see-through parts goes as it is.
const HEAVY = 1_000_000
async function light(file: string): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string }> {
  const as = { bytes: new Uint8Array(readFileSync(file)), type: TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream' }
  if (as.type !== 'image/png' || as.bytes.length < HEAVY) return as
  const { nativeImage } = await import('electron')
  const image = nativeImage.createFromPath(file)
  if (image.isEmpty() || image.toBitmap().some((v, i) => i % 4 === 3 && v < 255)) return as
  return { bytes: new Uint8Array(image.toJPEG(92)), type: 'image/jpeg' }
}

// A string in the input that names a file in the project folder goes up to the gateway and is replaced by its link.
async function uploadLocalFiles(root: string, key: string, value: unknown): Promise<unknown> {
  if (typeof value === 'string') {
    if (/^[a-z]+:/i.test(value)) return value
    const file = resolve(root, value)
    if (!file.startsWith(resolve(root) + sep) || !existsSync(file) || !statSync(file).isFile()) return value
    const { bytes, type } = await light(file)
    const r = await send(`${GATEWAY}/v1/files`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': type, 'content-length': String(bytes.length) }, body: bytes }, () => true)
    if (!r.ok) throw new Error(`uploading ${value}: ${r.status} ${await r.text()}`)
    return ((await r.json()) as { url: string }).url
  }
  if (Array.isArray(value)) return Promise.all(value.map((v) => uploadLocalFiles(root, key, v)))
  if (value && typeof value === 'object') return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await uploadLocalFiles(root, key, v)])))
  return value
}

// Whether a request failed before any of it was sent: the network was away, or no connection came about.
const NOT_CONNECTED = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'ENETDOWN', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT']
const causeOf = (error: unknown): { code?: string; syscall?: string; message?: string } => ((error as { cause?: unknown }).cause as object | undefined) ?? {}
export function neverSent(error: unknown): boolean {
  const { code, syscall, message } = causeOf(error)
  // Node reports several addresses tried in vain as one error without a syscall.
  return NOT_CONNECTED.includes(code ?? '') || (code === 'ETIMEDOUT' && syscall !== 'read' && syscall !== 'write') || /before secure TLS connection/.test(message ?? '')
}
export const networkReason = (error: unknown): string => [causeOf(error).code, causeOf(error).message].filter(Boolean).join(': ') || (error instanceof Error ? error.message : String(error))

// Sends a request up to three times while the network fails it in a way `again` allows.
export async function send(url: string, init: RequestInit, again: (error: unknown) => boolean, waits: number[] = [2_000, 10_000]): Promise<Response> {
  for (const wait of waits) {
    try {
      return await fetch(url, init)
    } catch (error) {
      if (!again(error)) throw error
      await new Promise((done) => setTimeout(done, wait))
    }
  }
  return fetch(url, init)
}

// The clip a full size is made from is named by its file; the gateway knows it by the name it gave the sample.
const withSample = (root: string, input: unknown): unknown => {
  const draft = (input as { draft?: unknown } | null)?.draft
  const sample = typeof draft === 'string' ? sampleOf(root, draft) : undefined
  return sample ? { ...(input as object), draft: sample } : input
}

// A submission is paid for, so one that may have reached the gateway is never sent twice.
export async function submitTask(root: string, key: string, model: string, input: unknown, text: (key: string, values?: Record<string, string | number>) => string): Promise<string> {
  const body = JSON.stringify({
    model,
    input: await uploadLocalFiles(root, key, withSample(root, input)).catch((error: unknown) => {
      throw error instanceof TypeError ? new Error(text('gen.notSent', { reason: networkReason(error) })) : error
    }),
  })
  const { r, answer } = await send(`${GATEWAY}/v1/tasks`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body }, neverSent)
    .then(async (r) => ({ r, answer: await r.text() }))
    .catch((error: unknown) => {
      throw new Error(text(neverSent(error) ? 'gen.notSent' : 'gen.maybeSent', { reason: networkReason(error) }))
    })
  if (!r.ok) throw new Error(`the gateway refused the task (${r.status}): ${answer}`)
  return (JSON.parse(answer) as { id: string }).id
}

// The agents' programs cannot hear, so what is heard in a sound is written down for them by a model that can. It is not
// told what the sound should be, or it would hear that.
const HEARS = 'google/gemini-3.8-flash'
const LISTEN = 'Write down everything that is heard, in order, a line for each: from which second to which; for words spoken, every word exactly as it is said, in its language, then who speaks (man, woman or child, about what age, what the voice is like), with what feeling and how fast; for other sounds what makes them, how loud and how near; for music its instruments, mood and pace. Then say what is wrong with the sound itself, at which second: words cut off, swallowed or garbled, clicks, noise, drops, a sudden end; or that nothing is. Only what is heard, without guessing what it is for.'
export async function hear(root: string, key: string, sound: { bytes: Uint8Array; format: 'wav' | 'mp3' }, by: { agentId: string; title: string }): Promise<string> {
  const kept = join(root, '.forelens', 'heard', `${createHash('sha256').update(sound.bytes).digest('hex').slice(0, 16)}.txt`)
  if (existsSync(kept)) return readFileSync(kept, 'utf8')
  const body = JSON.stringify({ model: HEARS, messages: [{ role: 'user', content: [{ type: 'text', text: LISTEN }, { type: 'input_audio', input_audio: { data: Buffer.from(sound.bytes).toString('base64'), format: sound.format } }] }] })
  const r = await send(`${GATEWAY}/v1/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body }, neverSent)
  if (!r.ok) throw new Error(`the gateway could not listen (${r.status}): ${(await r.text()).slice(0, 300)}`)
  const answer = (await r.json()) as { id: string; choices?: { message?: { content?: string } }[]; usage?: { cost?: number } }
  recordSpending(root, { kind: 'generation', id: answer.id, at: new Date().toISOString(), agentId: by.agentId, title: by.title, model: HEARS, costUsd: answer.usage?.cost ?? null, failed: false })
  const heard = answer.choices?.[0]?.message?.content?.trim()
  if (!heard) throw new Error('the gateway heard nothing')
  mkdirSync(dirname(kept), { recursive: true })
  writeFileSync(kept, heard)
  return heard
}

interface TaskState {
  status: 'queued' | 'running' | 'succeeded' | 'failed'
  outputs?: ({ type: 'file'; url: string; content_type?: string } | { type: 'value'; value: unknown })[]
  cost?: number
  error?: string | { message?: string }
}

const TASK_LIMIT_MS = 2 * 3600 * 1000
const POLL_MS = 15_000

// The files of the project folder an input names.
export const filesIn = (root: string, input: Record<string, unknown>): string[] =>
  Object.values(input).flat().flatMap((v) => {
    const file = typeof v === 'string' && !/^[a-z]+:/i.test(v) ? relative(root, resolve(root, v)) : '..'
    return file && !file.startsWith('..') && existsSync(join(root, file)) ? [file.split(sep).join('/')] : []
  })

// How long the clip will be: the duration asked for, or the model's own when left out; a model without that parameter
// follows its reference video, so that video's length.
export function clipSeconds(root: string, m: GatewayModel, input: Record<string, unknown>): number {
  const parameter = m.input_schema?.properties?.['duration']
  if (input['duration'] !== undefined || parameter) return Number(input['duration'] ?? parameter?.default) || 0
  const videos = Object.values(input).flat().filter((v): v is string => typeof v === 'string' && /\.(mp4|mov)$/i.test(v))
  return videos.reduce((longest, v) => {
    const file = resolve(root, v)
    return file.startsWith(resolve(root) + sep) && existsSync(file) ? Math.max(longest, movieSeconds(readFileSync(file))) : longest
  }, 0)
}

export const fileSeconds = (root: string, file: string): number => (existsSync(join(root, file)) ? movieSeconds(readFileSync(join(root, file))) : 0)

// The length an MP4 or MOV file states in its movie header; 0 when it states none.
function movieSeconds(bytes: Buffer): number {
  const at = bytes.indexOf('mvhd', bytes.indexOf('moov')) + 4
  if (at < 4 || at + 32 > bytes.length) return 0
  const long = bytes[at] === 1
  const scale = bytes.readUInt32BE(at + (long ? 20 : 12))
  const length = long ? Number(bytes.readBigUInt64BE(at + 24)) : bytes.readUInt32BE(at + 16)
  return scale > 0 ? Math.round((length / scale) * 10) / 10 : 0
}

// The results of a finished task; null when a file did not come through, so the task is read again.
async function download(outputs: NonNullable<TaskState['outputs']>): Promise<({ value: unknown } | { url: string; type: string; bytes: Buffer })[] | null> {
  try {
    return await Promise.all(
      outputs.map(async (out) => {
        if (out.type === 'value') return { value: out.value }
        const got = await fetch(out.url)
        if (!got.ok) throw new Error(`${got.status}`)
        return { url: out.url, type: out.content_type ?? got.headers.get('content-type') ?? '', bytes: Buffer.from(await got.arrayBuffer()) }
      }),
    )
  } catch {
    return null
  }
}

// The tasks a project is waiting for, kept in its folder so that they are waited for again after ForeLens was closed.
const waitingFile = (root: string): string => join(root, '.forelens', 'generating.json')
// `scene`: the scene the clip is the whole real video of. `shows`: who or what the picture is of. `scenes`: the scenes it is made for. `job`: the background job the chat shows it as, when it is not
// the task's own id. `from`: the project's files it is made from. `reportTo`: who handed out the work it belongs to. `costUsd`: its estimate. `got`: its result is in, and somebody
// who did not make it is looking at it.
const WaitingSchema = z.array(z.object({ id: z.string(), title: z.string(), agentId: z.string(), scene: z.string().optional(), shows: z.string().optional(), state: z.string().optional(), scenes: z.array(z.string()).optional(), model: z.string().optional(), job: z.string().optional(), from: z.array(z.string()).optional(), prompt: z.string().optional(), reportTo: ReportToSchema.optional(), costUsd: z.number().optional(), got: z.object({ report: z.string(), files: z.array(z.string()) }).optional() }))
export type WaitingTask = z.infer<typeof WaitingSchema>[number]
export function waitingTasks(root: string): WaitingTask[] {
  try {
    return WaitingSchema.parse(JSON.parse(readFileSync(waitingFile(root), 'utf8')))
  } catch {
    return []
  }
}
export const beingJudged = (root: string): string[] => waitingTasks(root).flatMap((w) => w.got?.files ?? [])
export function setWaiting(root: string, task: WaitingTask, waiting: boolean): void {
  mkdirSync(join(root, '.forelens'), { recursive: true })
  writeFileSync(waitingFile(root), JSON.stringify([...waitingTasks(root).filter((x) => x.id !== task.id), ...(waiting ? [task] : [])]))
}

// Reads the task until it ends and keeps its files in the project's generated/ folder; the report names them.
export async function waitForTask(root: string, key: string, { id, title, agentId, model }: WaitingTask, text: (key: string, values?: Record<string, string | number>) => string): Promise<{ report: string; files: string[]; sample?: string }> {
  const end = Date.now() + TASK_LIMIT_MS
  let recorded = false
  for (;;) {
    // The generation is paid for and goes on at the gateway, so a read that fails on the way is asked again.
    const r = await fetch(`${GATEWAY}/v1/tasks/${id}`, { headers: { authorization: `Bearer ${key}` } }).catch(() => null)
    if (r && !r.ok && r.status < 500 && r.status !== 408 && r.status !== 429) throw new Error(`reading task ${id}: ${r.status} ${await r.text()}`)
    const task = r?.ok ? ((await r.json().catch(() => ({ status: 'running' }))) as TaskState) : ({ status: 'running' } as TaskState)
    // What it cost is known as soon as it ends, also when its files take longer to come down.
    if ((task.status === 'failed' || task.status === 'succeeded') && !recorded) {
      recorded = true
      recordSpending(root, { kind: 'generation', id, at: new Date().toISOString(), agentId, title, ...(model ? { model } : {}), costUsd: task.cost ?? null, failed: task.status === 'failed' })
    }
    if (task.status === 'failed') throw new Error(typeof task.error === 'string' ? task.error : (task.error?.message ?? 'the task failed'))
    const files = task.status === 'succeeded' ? await download(task.outputs ?? []) : null
    if (files) {
      const dir = join(root, 'generated')
      mkdirSync(dir, { recursive: true })
      const slug = title.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 40) || 'output'
      const lines: string[] = []
      const saved: string[] = []
      let n = 0
      let sample: string | undefined
      for (const out of files) {
        if ('value' in out) {
          if (typeof out.value === 'string' && out.value.startsWith('orf_')) {
            sample = out.value
            continue
          }
          lines.push(`value: ${JSON.stringify(out.value)}`)
          continue
        }
        const name = `${slug}-${id.slice(-8)}-${n++}${EXTENSIONS[out.type.split(';')[0]!] ?? extname(new URL(out.url).pathname) ?? ''}`
        writeFileSync(join(dir, name), out.bytes)
        lines.push(`generated/${name}`)
        saved.push(`generated/${name}`)
      }
      const report = `${[...(task.cost !== undefined ? [text('gen.done.cost', { cost: usd(task.cost) })] : []), text('gen.done')].join('\n\n')}\n\n${lines.map((l) => `- ${l}`).join('\n')}`
      return { report, files: saved, ...(sample ? { sample } : {}) }
    }
    if (Date.now() > end) throw new Error(`task ${id} did not finish within two hours`)
    await new Promise((done) => setTimeout(done, POLL_MS))
  }
}
