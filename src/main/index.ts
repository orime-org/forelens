import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, nativeTheme } from 'electron'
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
  createWindow()
})
app.on('window-all-closed', () => app.quit())
