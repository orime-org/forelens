import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, nativeTheme } from 'electron'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { exportFileName } from '../shared/export-plan.js'
import { readingSample } from '../shared/samples/reading.js'
import type { SceneBundle } from '../shared/scene-file.js'
import { openSceneProject, seedProject } from './scene-store.js'
import { loadSettings, saveSettings, type Settings } from './settings.js'

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    title: 'ForeLens',
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
}

void app.whenReady().then(() => {
  const dir = app.getPath('userData')
  nativeTheme.themeSource = loadSettings(dir).theme
  ipcMain.handle('settings:get', (): Settings => loadSettings(dir))
  ipcMain.handle('settings:set', (_event, next: unknown): Settings => {
    saveSettings(dir, next as Settings)
    const saved = loadSettings(dir)
    nativeTheme.themeSource = saved.theme
    return saved
  })
  // Until projects can be created from the interface, the app opens one project and seeds it with the reading scene on first run.
  const projectRoot = join(dir, 'projects', 'reading')
  if (!existsSync(join(projectRoot, 'project.json'))) seedProject(projectRoot, readingSample())
  const project = openSceneProject(projectRoot)
  app.on('will-quit', () => project.close())
  ipcMain.handle('project:scene', (): SceneBundle => project.bundle('reading'))
  ipcMain.handle('project:audio', (_event, file: unknown): Uint8Array => project.audio(z.string().parse(file)))
  const target = z.union([z.object({ kind: z.literal('cut') }), z.object({ kind: z.literal('camera'), cameraId: z.string() })])
  ipcMain.handle('export:save', (_event, rawTarget: unknown, bytes: unknown): string => {
    if (!(bytes instanceof Uint8Array)) throw new Error('export bytes must be a Uint8Array')
    const exportsDir = join(projectRoot, 'exports')
    mkdirSync(exportsDir, { recursive: true })
    const file = join(exportsDir, exportFileName('reading', target.parse(rawTarget), new Date()))
    writeFileSync(file, bytes)
    return file
  })
  createWindow()
})
app.on('window-all-closed', () => app.quit())
