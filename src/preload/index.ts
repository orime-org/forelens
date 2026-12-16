import { contextBridge, ipcRenderer, webUtils } from 'electron'

contextBridge.exposeInMainWorld('forelens', {
  version: 1,
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (settings: unknown) => ipcRenderer.invoke('settings:set', settings),
  getProjectState: () => ipcRenderer.invoke('project:state'),
  getScene: () => ipcRenderer.invoke('project:scene'),
  checkPhysics: (scene: unknown) => ipcRenderer.invoke('physics:check', scene),
  addWaiver: (root: string, sceneId: string, waiver: unknown) => ipcRenderer.invoke('project:addWaiver', root, sceneId, waiver),
  removeWaiver: (root: string, sceneId: string, waiverId: string) => ipcRenderer.invoke('project:removeWaiver', root, sceneId, waiverId),
  applyOperation: (root: string, sceneId: string, op: unknown) => ipcRenderer.invoke('project:applyOperation', root, sceneId, op),
  removeOperation: (root: string, sceneId: string, opId: string) => ipcRenderer.invoke('project:removeOperation', root, sceneId, opId),
  saveWorld: (root: string, world: unknown) => ipcRenderer.invoke('project:saveWorld', root, world),
  getAudio: (file: string) => ipcRenderer.invoke('project:audio', file),
  showPage: (key: string, html: string) => ipcRenderer.invoke('page:show', key, html),
  saveExport: (root: string | null, target: unknown, bytes: Uint8Array) => ipcRenderer.invoke('export:save', root, target, bytes),
  newProject: () => ipcRenderer.invoke('project:new'),
  openProject: () => ipcRenderer.invoke('project:open'),
  reopenProject: (root: string) => ipcRenderer.invoke('project:reopen', root),
  closeProject: () => ipcRenderer.invoke('project:close'),
  pickProjectsDir: () => ipcRenderer.invoke('settings:pickProjectsDir'),
  notify: (note: { id: string; title: string; body: string }) => ipcRenderer.invoke('app:notify', note),
  onNotificationOpen: (listener: (id: string) => void) => {
    const handler = (_event: unknown, id: string): void => listener(id)
    ipcRenderer.on('notification:open', handler)
    return () => ipcRenderer.removeListener('notification:open', handler)
  },
  pathForFile: (file: File) => webUtils.getPathForFile(file),
})
