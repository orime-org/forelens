import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, Notification } from 'electron'
import { existsSync, readdirSync } from 'node:fs'
import { z } from 'zod'
import { exportFileName, ExportTargetSchema } from '../shared/export-plan.js'
import type { ProjectOpenResult, ProjectProblem } from '../shared/project-problem.js'
import type { SceneBundle } from '../shared/scene-file.js'
import { setAppMenu } from './menu.js'
import { writeFileAtomic } from './project-store.js'
import { ProjectHost, reason, SCENE_ID } from './project-host.js'
import { SYSTEM_FILES } from '../shared/system-files.js'
import { loadSettings, projectsBase, saveSettings, SettingsSchema, untitledIn, type Settings } from './settings.js'
import { textFor } from './text.js'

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
  // The window only ever shows the app: a dropped file or link never replaces it, and pages open no windows
  // (Electron security checklist, items 13 and 14).
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
}

// Notifications still on screen; Electron only fires a notification's click while something holds it.
const shown = new Set<Notification>()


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

  const host = new ProjectHost(dir)
  host.start()
  const pickFolder = async (sender: Electron.WebContents, properties: NonNullable<Electron.OpenDialogOptions['properties']>, defaultPath?: string): Promise<string | null> => {
    const picked = await dialog.showOpenDialog(BrowserWindow.fromWebContents(sender)!, { properties, ...(defaultPath ? { defaultPath } : {}) })
    return picked.canceled ? null : (picked.filePaths[0] ?? null)
  }
  const opened = (problem: ProjectProblem | null): ProjectOpenResult => (problem ? { problem } : { root: host.state().root! })
  app.on('will-quit', () => host.dispose())
  ipcMain.handle('project:state', () => host.state())
  ipcMain.handle('project:scene', (): SceneBundle => host.project().bundle(SCENE_ID))
  ipcMain.handle('project:audio', (_event, file: unknown): Uint8Array => host.project().audio(z.string().parse(file)))
  ipcMain.handle('project:new', async (event): Promise<ProjectOpenResult | null> => {
    // Named and placed like a saved file (as Unity Hub, Android Studio and IntelliJ ask for a project name and a
    // location); the project becomes a new folder of that name.
    const t = textFor(loadSettings(dir).language)
    const base = projectsBase(dir)
    const picked = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender)!, {
      defaultPath: base ? join(base, untitledIn(base, t('project.newDialog.untitled'))) : t('project.newDialog.untitled'),
      nameFieldLabel: t('project.newDialog.name'),
      buttonLabel: t('project.newDialog.create'),
      properties: ['createDirectory', 'showOverwriteConfirmation'],
      // The project is a folder made after the dialog closes, so tags typed here would land on nothing.
      showsTagField: false,
    })
    if (picked.canceled || !picked.filePath) return null
    const root = picked.filePath
    try {
      if (existsSync(join(root, 'project.json'))) return { problem: { code: 'alreadyProject', path: root } }
      if (existsSync(root) && readdirSync(root).some((name) => !SYSTEM_FILES.has(name))) return { problem: { code: 'notEmpty', path: root } }
    } catch (error) {
      // The name taken by a file (ENOTDIR), a folder that cannot be listed (EACCES).
      return { problem: { code: 'notCreated', path: root, detail: reason(error) } }
    }
    return opened(host.open(root, true))
  })
  ipcMain.handle('project:open', async (event): Promise<ProjectOpenResult | null> => {
    const root = await pickFolder(event.sender, ['openDirectory'])
    if (!root) return null
    if (!existsSync(join(root, 'project.json'))) return { problem: { code: 'notProject', path: root } }
    return opened(host.open(root))
  })
  ipcMain.handle('project:reopen', (_event, root: unknown): ProjectOpenResult => opened(host.reopen(z.string().parse(root))))
  ipcMain.handle('project:close', () => host.close())
  ipcMain.handle('settings:pickProjectsDir', (event) => pickFolder(event.sender, ['openDirectory', 'createDirectory'], projectsBase(dir)))
  // A project with a folder saves into its exports/; one without (the sample, a project made on the home page) asks.
  ipcMain.handle('export:save', async (event, root: unknown, target: unknown, bytes: unknown): Promise<string | null> => {
    if (!(bytes instanceof Uint8Array)) throw new Error('export bytes must be a Uint8Array')
    if (typeof root === 'string') return host.saveExport(root, target, bytes)
    const picked = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender)!, { defaultPath: exportFileName(SCENE_ID, ExportTargetSchema.parse(target), new Date()) })
    if (picked.canceled || !picked.filePath) return null
    writeFileAtomic(picked.filePath, bytes)
    return picked.filePath
  })
  // Shown by the system only while the window is not in front; a click brings it back and opens what it points at.
  ipcMain.handle('app:notify', (event, raw: unknown) => {
    const { id, title, body } = z.object({ id: z.string(), title: z.string(), body: z.string() }).parse(raw)
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win || win.isFocused() || !Notification.isSupported()) return false
    const note = new Notification({ title, body })
    shown.add(note)
    note.on('close', () => shown.delete(note))
    note.on('click', () => {
      shown.delete(note)
      win.show()
      win.focus()
      event.sender.send('notification:open', id)
    })
    note.show()
    return true
  })
  createWindow()
})
app.on('window-all-closed', () => app.quit())
