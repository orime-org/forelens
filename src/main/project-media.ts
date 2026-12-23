import { randomUUID } from 'node:crypto'
import { ipcMain, protocol, type WebContents } from 'electron'
import { pathOf, serveFile } from './serve-file.js'

// Videos and pictures an agent made in the open project folder, for the window to play: forelens-file://project/<path>.
// A scheme is registered before the app is ready.
export const MEDIA_SCHEME = 'forelens-file'
protocol.registerSchemesAsPrivileged([{ scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }])

export function serveProjectMedia(root: () => string | null): void {
  protocol.handle(MEDIA_SCHEME, (request) => {
    const open = root()
    if (!open) return new Response(null, { status: 404 })
    return serveFile(open, pathOf(request), request)
  })
}

// Work only the window can do (rendering and encoding video), asked for by the main process and answered with bytes.
const waiting = new Map<string, { resolve(bytes: Uint8Array): void; reject(error: Error): void }>()
ipcMain.handle('window:reply', (_event, id: string, bytes: Uint8Array | null, error: string | null) => {
  const w = waiting.get(id)
  waiting.delete(id)
  if (!w) return
  if (bytes) w.resolve(bytes)
  else w.reject(new Error(error ?? 'the window could not do it'))
})

export function askWindow(target: () => WebContents | null, request: object): Promise<Uint8Array> {
  const contents = target()
  if (!contents || contents.isDestroyed()) return Promise.reject(new Error('the ForeLens window is not open'))
  const id = randomUUID()
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    contents.send('window:request', id, request)
  })
}
