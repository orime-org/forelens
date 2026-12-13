import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('forelens', {
  version: 1,
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (settings: unknown) => ipcRenderer.invoke('settings:set', settings),
  getProblem: () => ipcRenderer.invoke('project:problem'),
  getScene: () => ipcRenderer.invoke('project:scene'),
  getAudio: (file: string) => ipcRenderer.invoke('project:audio', file),
  saveExport: (target: unknown, bytes: Uint8Array) => ipcRenderer.invoke('export:save', target, bytes),
  newProject: () => ipcRenderer.invoke('project:new'),
  openProject: () => ipcRenderer.invoke('project:open'),
})
