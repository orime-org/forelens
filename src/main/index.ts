import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from 'electron'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { z } from 'zod'
import { exportFileName, ExportTargetSchema } from '../shared/export-plan.js'
import { readingSample } from '../shared/samples/reading.js'
import type { ProjectProblem } from '../shared/project-problem.js'
import type { SceneBundle } from '../shared/scene-file.js'
import { setAppMenu } from './menu.js'
import { NewerProjectError, writeFileAtomic } from './project-store.js'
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
  problem: ProjectProblem | null
}

// Files the operating system writes into folders the user browses; a folder holding only these is empty to the user.
const SYSTEM_FILES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini'])

// Opening succeeds only when the scene reads back. Seeds a new film (starting from the reading scene) only when asked:
// a remembered folder that lost its project is reported.
function openAt(root: string, seed: boolean): OpenProject {
  const exists = existsSync(join(root, 'project.json'))
  if (!exists && !seed) return { root, project: null, problem: { code: 'moved', path: root } }
  const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error))
  if (!exists) {
    try {
      seedProject(root, readingSample())
    } catch (error) {
      return { root, project: null, problem: { code: 'notCreated', path: root, detail: reason(error) } }
    }
  }
  let project: SceneProject | null = null
  try {
    project = openSceneProject(root)
    project.bundle(SCENE_ID)
    return { root, project, problem: null }
  } catch (error) {
    project?.close()
    if (error instanceof NewerProjectError) return { root, project: null, problem: { code: 'newerVersion', path: root } }
    return { root, project: null, problem: { code: 'unreadable', path: root, detail: reason(error) } }
  }
}

void app.whenReady().then(() => {
  const dir = app.getPath('userData')
  nativeTheme.themeSource = loadSettings(dir).theme
  setAppMenu(loadSettings(dir).language)
  ipcMain.handle('settings:get', (): Settings => loadSettings(dir))
  ipcMain.handle('settings:set', (_event, next: unknown): Settings => {
    // Which project is open is the main process's to record, never the renderer's copy.
    saveSettings(dir, { ...SettingsSchema.parse(next), lastProject: loadSettings(dir).lastProject })
    const saved = loadSettings(dir)
    nativeTheme.themeSource = saved.theme
    setAppMenu(saved.language)
    return saved
  })

  const remembered = loadSettings(dir).lastProject
  let current = remembered ? openAt(remembered, false) : openAt(join(dir, 'projects', 'reading'), true)
  const project = (): SceneProject => {
    if (!current.project) throw new Error(`no project is open: ${current.problem?.code}`)
    return current.project
  }
  // The open project stays open until the next one has read back and is remembered; the window then reloads into it.
  const switchTo = (root: string, seed: boolean, sender: Electron.WebContents): ProjectProblem | null => {
    const next = openAt(root, seed)
    if (!next.project) return next.problem
    try {
      saveSettings(dir, { ...loadSettings(dir), lastProject: root })
    } catch (error) {
      next.project.close()
      throw error
    }
    current.project?.close()
    current = next
    sender.reload()
    return null
  }
  const pickFolder = async (sender: Electron.WebContents, properties: NonNullable<Electron.OpenDialogOptions['properties']>): Promise<string | null> => {
    const picked = await dialog.showOpenDialog(BrowserWindow.fromWebContents(sender)!, { properties })
    return picked.canceled ? null : (picked.filePaths[0] ?? null)
  }
  app.on('will-quit', () => current.project?.close())
  ipcMain.handle('project:problem', (): ProjectProblem | null => current.problem)
  ipcMain.handle('project:scene', (): SceneBundle => project().bundle(SCENE_ID))
  ipcMain.handle('project:audio', (_event, file: unknown): Uint8Array => project().audio(z.string().parse(file)))
  ipcMain.handle('project:new', async (event): Promise<ProjectProblem | null> => {
    const root = await pickFolder(event.sender, ['openDirectory', 'createDirectory', 'promptToCreate'])
    if (!root) return null
    if (existsSync(join(root, 'project.json'))) return { code: 'alreadyProject', path: root }
    if (existsSync(root) && readdirSync(root).some((name) => !SYSTEM_FILES.has(name))) return { code: 'notEmpty', path: root }
    return switchTo(root, true, event.sender)
  })
  ipcMain.handle('project:open', async (event): Promise<ProjectProblem | null> => {
    const root = await pickFolder(event.sender, ['openDirectory'])
    if (!root) return null
    if (!existsSync(join(root, 'project.json'))) return { code: 'notProject', path: root }
    return switchTo(root, false, event.sender)
  })
  ipcMain.handle('export:save', (_event, rawTarget: unknown, bytes: unknown): string => {
    if (!(bytes instanceof Uint8Array)) throw new Error('export bytes must be a Uint8Array')
    const exportsDir = join(current.root, 'exports')
    mkdirSync(exportsDir, { recursive: true })
    const file = join(exportsDir, exportFileName(SCENE_ID, ExportTargetSchema.parse(rawTarget), new Date()))
    writeFileAtomic(file, bytes)
    return file
  })
  createWindow()
})
app.on('window-all-closed', () => app.quit())
