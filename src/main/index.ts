import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from 'electron'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { exportFileName, ExportTargetSchema } from '../shared/export-plan.js'
import { readingSample } from '../shared/samples/reading.js'
import type { SceneBundle } from '../shared/scene-file.js'
import { openSceneProject, seedProject, type SceneProject } from './scene-store.js'
import { loadSettings, saveSettings, SettingsSchema, type Settings } from './settings.js'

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

// The scene every project holds until projects can contain more than the starting scene.
const SCENE_ID = 'reading'

interface OpenProject {
  root: string
  project: SceneProject | null
  // Why the project could not be opened; shown in the window instead of the scene.
  error: Error | null
}

function openAt(root: string): OpenProject {
  try {
    // A folder without a project becomes a new film that starts from the reading scene.
    if (!existsSync(join(root, 'project.json'))) seedProject(root, readingSample())
    return { root, project: openSceneProject(root), error: null }
  } catch (error) {
    return { root, project: null, error: error instanceof Error ? error : new Error(String(error)) }
  }
}

void app.whenReady().then(() => {
  const dir = app.getPath('userData')
  nativeTheme.themeSource = loadSettings(dir).theme
  ipcMain.handle('settings:get', (): Settings => loadSettings(dir))
  ipcMain.handle('settings:set', (_event, next: unknown): Settings => {
    // Which project is open is the main process's to record, never the renderer's copy.
    saveSettings(dir, { ...SettingsSchema.parse(next), lastProject: loadSettings(dir).lastProject })
    const saved = loadSettings(dir)
    nativeTheme.themeSource = saved.theme
    return saved
  })

  let current = openAt(loadSettings(dir).lastProject ?? join(dir, 'projects', 'reading'))
  const project = (): SceneProject => {
    if (!current.project) throw current.error ?? new Error('no project is open')
    return current.project
  }
  const switchTo = (root: string, sender: Electron.WebContents): void => {
    current.project?.close()
    current = openAt(root)
    saveSettings(dir, { ...loadSettings(dir), lastProject: root })
    sender.reload()
  }
  app.on('will-quit', () => current.project?.close())
  ipcMain.handle('project:scene', (): SceneBundle => project().bundle(SCENE_ID))
  ipcMain.handle('project:audio', (_event, file: unknown): Uint8Array => project().audio(z.string().parse(file)))
  ipcMain.handle('project:new', async (event): Promise<void> => {
    const picked = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory', 'promptToCreate'] })
    const root = picked.filePaths[0]
    if (picked.canceled || !root) return
    if (existsSync(join(root, 'project.json'))) throw new Error(`${root} already holds a project; use Open`)
    switchTo(root, event.sender)
  })
  ipcMain.handle('project:open', async (event): Promise<void> => {
    const picked = await dialog.showOpenDialog({ properties: ['openDirectory'] })
    const root = picked.filePaths[0]
    if (picked.canceled || !root) return
    if (!existsSync(join(root, 'project.json'))) throw new Error(`${root} is not a ForeLens project`)
    switchTo(root, event.sender)
  })
  ipcMain.handle('export:save', (_event, rawTarget: unknown, bytes: unknown): string => {
    if (!(bytes instanceof Uint8Array)) throw new Error('export bytes must be a Uint8Array')
    const exportsDir = join(current.root, 'exports')
    mkdirSync(exportsDir, { recursive: true })
    const file = join(exportsDir, exportFileName(SCENE_ID, ExportTargetSchema.parse(rawTarget), new Date()))
    writeFileSync(file, bytes)
    return file
  })
  createWindow()
})
app.on('window-all-closed', () => app.quit())
