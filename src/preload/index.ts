import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('forelens', {
  version: 1,
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (settings: unknown) => ipcRenderer.invoke('settings:set', settings),
  getScene: () => ipcRenderer.invoke('project:scene'),
  saveExport: (target: unknown, bytes: Uint8Array) => ipcRenderer.invoke('export:save', target, bytes),
})
