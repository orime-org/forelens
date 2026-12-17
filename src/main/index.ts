import { dirname, join } from 'node:path'
import { agentStatus, agentWorkdir, runAgent, stopAgent } from './agent-runner.js'
import { hasGatewayKey, saveGatewayKey } from './gateway-key.js'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, Notification } from 'electron'
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { exportFileName, ExportTargetSchema } from '../shared/export-plan.js'
import type { PhysicsReport } from '../shared/physics.js'
import type { ProjectOpenResult, ProjectProblem } from '../shared/project-problem.js'
import type { PhysicsInput, SceneBundle } from '../shared/scene-file.js'
import { serveAgentPages, staysPut, trackPages } from './agent-pages.js'
import { setAppMenu } from './menu.js'
import { writeFileAtomic } from './project-store.js'
import { checkPhysics } from './physics-check.js'
import { ProjectHost, SCENE_ID } from './project-host.js'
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
  win.webContents.on('will-frame-navigate', (details) => {
    if (staysPut(details, win.webContents.mainFrame)) details.preventDefault()
  })
  trackPages(win.webContents)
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

  serveAgentPages()
  const host = new ProjectHost(dir)
  host.start()
  const pickFolder = async (sender: Electron.WebContents, properties: NonNullable<Electron.OpenDialogOptions['properties']>, defaultPath?: string): Promise<string | null> => {
    const picked = await dialog.showOpenDialog(BrowserWindow.fromWebContents(sender)!, { properties, ...(defaultPath ? { defaultPath } : {}) })
    return picked.canceled ? null : (picked.filePaths[0] ?? null)
  }
  const opened = (problem: ProjectProblem | null): ProjectOpenResult => (problem ? { problem } : { root: host.state().root! })
  app.on('will-quit', () => host.dispose())
  ipcMain.handle('agent:status', (_event, program: unknown) => agentStatus(z.enum(['claude', 'codex']).parse(program)))
  ipcMain.handle('agent:run', (event, runId: unknown, program: unknown, projectId: unknown, root: unknown, prompt: unknown, dirs: unknown) => {
    // A project kept in a folder is the agent's working folder; one kept in memory gets a folder of its own.
    const cwd = typeof root === 'string' ? root : agentWorkdir(loadSettings(dir).projectsDir!, z.string().parse(projectId))
    runAgent(z.string().parse(runId), z.enum(['claude', 'codex']).parse(program), cwd, z.string().parse(prompt), z.array(z.string()).parse(dirs), (e) => {
      if (!event.sender.isDestroyed()) event.sender.send('agent:event', e)
    })
  })
  ipcMain.handle('agent:stop', (_event, runId: unknown) => stopAgent(z.string().parse(runId)))
  ipcMain.handle('project:state', () => host.state())
  ipcMain.handle('project:scene', (): SceneBundle => host.project().bundle(SCENE_ID))
  ipcMain.handle('project:audio', (_event, file: unknown): Uint8Array => host.project().audio(z.string().parse(file)))
  // Every scene the window shows is checked here, where the agents' changes are checked too.
  ipcMain.handle('physics:check', (_event, scene: PhysicsInput): PhysicsReport => checkPhysics(scene))
  ipcMain.handle('project:addWaiver', (_event, root: unknown, sceneId: unknown, waiver: unknown) => host.addWaiver(root, z.string().parse(sceneId), waiver))
  ipcMain.handle('project:removeWaiver', (_event, root: unknown, sceneId: unknown, waiverId: unknown) => host.removeWaiver(root, z.string().parse(sceneId), z.string().parse(waiverId)))
  ipcMain.handle('project:applyOperation', (_event, root: unknown, sceneId: unknown, op: unknown) => host.applyOperation(root, z.string().parse(sceneId), op))
  ipcMain.handle('project:saveWorld', (_event, root: unknown, world: unknown) => host.saveWorld(root, world))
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
    return opened(host.open(picked.filePath, true))
  })
  // A project started from the home input lives in a folder of its own, which the user picks or makes here. A folder
  // that holds anything already, or is another project, is reported so the dialog can ask for another.
  ipcMain.handle('project:pickFolder', async (event): Promise<{ path: string; problem: 'notEmpty' | 'alreadyProject' | null } | null> => {
    const path = await pickFolder(event.sender, ['openDirectory', 'createDirectory', 'promptToCreate'], projectsBase(dir))
    if (!path) return null
    saveSettings(dir, { ...loadSettings(dir), projectsDir: dirname(path) })
    if (existsSync(join(path, 'project.json'))) return { path, problem: 'alreadyProject' }
    if (existsSync(path) && readdirSync(path).some((name) => !name.startsWith('.'))) return { path, problem: 'notEmpty' }
    return { path, problem: null }
  })
  ipcMain.handle('project:create', (_event, path: unknown): ProjectOpenResult => opened(host.open(z.string().parse(path), true)))
  ipcMain.handle('gateway:has', () => hasGatewayKey(dir))
  ipcMain.handle('gateway:set', (_event, key: unknown) => saveGatewayKey(dir, z.string().parse(key).trim()))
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

  // End-to-end runs keep one window open and start each case from here: the settings a first start reads, the project
  // they remember, the system dialogs as they were, the window at its first size. The case then loads the window again.
  if (process.env.FORELENS_E2E === '1') {
    const dialogs = Object.fromEntries(Object.getOwnPropertyNames(dialog).map((name) => [name, (dialog as unknown as Record<string, unknown>)[name]]))
    ;(globalThis as { forelensRestart?: (settings: string | null) => void }).forelensRestart = (settings) => {
      const file = join(dir, 'settings.json')
      if (settings === null) rmSync(file, { recursive: true, force: true })
      else writeFileSync(file, settings)
      Object.assign(dialog, dialogs)
      shown.forEach((note) => note.close())
      shown.clear()
      nativeTheme.themeSource = loadSettings(dir).theme
      setAppMenu(loadSettings(dir).language)
      host.restart()
      BrowserWindow.getAllWindows().forEach((win) => win.setSize(1440, 900))
    }
  }
})
app.on('window-all-closed', () => app.quit())
