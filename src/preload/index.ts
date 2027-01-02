import { contextBridge, ipcRenderer, webUtils } from 'electron'

contextBridge.exposeInMainWorld('forelens', {
  version: 1,
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (settings: unknown) => ipcRenderer.invoke('settings:set', settings),
  getProjectState: () => ipcRenderer.invoke('project:state'),
  getProjectStart: () => ipcRenderer.invoke('project:start'),
  readProjectFile: (root: string, file: string) => ipcRenderer.invoke('project:readFile', root, file),
  addScene: (root: string, id: string, place: { id: string; name: string } | null) => ipcRenderer.invoke('project:addScene', root, id, place),
  sceneBundle: (id: string) => ipcRenderer.invoke('project:sceneBundle', id),
  watchProject: (root: string | null) => ipcRenderer.invoke('project:watch', root),
  onProjectChanged: (listener: () => void) => {
    const handler = (): void => listener()
    ipcRenderer.on('project:changed', handler)
    return () => ipcRenderer.removeListener('project:changed', handler)
  },
  checkPhysics: (scene: unknown) => ipcRenderer.invoke('physics:check', scene),
  addWaiver: (root: string, sceneId: string, waiver: unknown) => ipcRenderer.invoke('project:addWaiver', root, sceneId, waiver),
  removeWaiver: (root: string, sceneId: string, waiverId: string) => ipcRenderer.invoke('project:removeWaiver', root, sceneId, waiverId),
  setShotMaker: (root: string, sceneId: string, cutId: string, shotId: string, maker: string) =>
    ipcRenderer.invoke('project:setShotMaker', root, sceneId, cutId, shotId, maker),
  applyOperation: (root: string, sceneId: string, op: unknown) => ipcRenderer.invoke('project:applyOperation', root, sceneId, op),
  savePictureSize: (root: string, width: number, height: number) => ipcRenderer.invoke('project:savePictureSize', root, width, height),
  saveWorld: (root: string, world: unknown) => ipcRenderer.invoke('project:saveWorld', root, world),
  getAudio: (file: string) => ipcRenderer.invoke('project:audio', file),
  getVoice: (line: unknown) => ipcRenderer.invoke('project:voice', line),
  showPage: (key: string, html: string, file?: string) => ipcRenderer.invoke('page:show', key, html, file),
  saveExport: (root: string | null, target: unknown, bytes: Uint8Array, srt: string | null) => ipcRenderer.invoke('export:save', root, target, bytes, srt),
  saveEdit: (root: string | null, editor: string, plan: unknown) => ipcRenderer.invoke('export:edit', root, editor, plan),
  soundApart: (root: string, wav: Uint8Array, spoken: boolean) => ipcRenderer.invoke('export:soundApart', root, wav, spoken),
  draftEditors: () => ipcRenderer.invoke('export:draftEditors'),
  joinedFiles: (root: string) => ipcRenderer.invoke('project:joinedFiles', root),
  showExport: (file: string) => ipcRenderer.invoke('export:show', file),
  pickProjectFolder: () => ipcRenderer.invoke('project:pickFolder'),
  createProject: (path: string) => ipcRenderer.invoke('project:create', path),
  createFromSample: (title: string, scenes: unknown) => ipcRenderer.invoke('project:createFromSample', title, scenes),
  prepareProgram: (program: string, step: string, method?: string) => ipcRenderer.invoke('agent:prepare', program, step, method),
  pickAgentModel: (id: string, value: string) => ipcRenderer.invoke('agent:pickModel', id, value),
  openAgentTerminal: (id: string) => ipcRenderer.invoke('agent:openTerminal', id),
  listAgents: () => ipcRenderer.invoke('agent:list'),
  gatewayKeyEnd: () => ipcRenderer.invoke('gateway:end'),
  setGatewayKey: (key: string) => ipcRenderer.invoke('gateway:set', key),
  outsideTools: (root: string | null) => ipcRenderer.invoke('outside:list', root),
  addOutsideTools: (root: string | null, pasted: string) => ipcRenderer.invoke('outside:add', root, pasted),
  removeOutsideTool: (id: string) => ipcRenderer.invoke('outside:remove', id),
  askAgainForOutsideTool: (id: string) => ipcRenderer.invoke('outside:askAgain', id),
  allowedSoftware: () => ipcRenderer.invoke('computer:allowed'),
  askAgainForSoftware: (id: string) => ipcRenderer.invoke('computer:askAgain', id),
  allowedFiles: () => ipcRenderer.invoke('files:allowed'),
  askAgainForFiles: (path: string) => ipcRenderer.invoke('files:askAgain', path),
  checkOutsideTool: (id: string) => ipcRenderer.invoke('outside:check', id),
  signInToOutsideTool: (id: string) => ipcRenderer.invoke('outside:signIn', id),
  appVersion: () => ipcRenderer.invoke('app:version'),
  latestRelease: () => ipcRenderer.invoke('app:latest'),
  onShowAbout: (listener: () => void) => {
    const handler = (): void => listener()
    ipcRenderer.on('about:show', handler)
    return () => ipcRenderer.removeListener('about:show', handler)
  },
  openProjectAt: (root: string) => ipcRenderer.invoke('project:openAt', root),
  reopenProject: (root: string) => ipcRenderer.invoke('project:reopen', root),
  closeProject: () => ipcRenderer.invoke('project:close'),
  notify: (note: { id: string; title: string; body: string }) => ipcRenderer.invoke('app:notify', note),
  onNotificationOpen: (listener: (id: string) => void) => {
    const handler = (_event: unknown, id: string): void => listener(id)
    ipcRenderer.on('notification:open', handler)
    return () => ipcRenderer.removeListener('notification:open', handler)
  },
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  agentStatus: (program: string) => ipcRenderer.invoke('agent:status', program),
  runAgent: (run: unknown) => ipcRenderer.invoke('agent:run', run),
  sayToAgent: (runId: string, text: string) => ipcRenderer.invoke('agent:say', runId, text),
  stopAgent: (runId: string) => ipcRenderer.invoke('agent:stop', runId),
  answerAgent: (root: string | null, message: unknown) => ipcRenderer.invoke('agent:answer', root, message),
  resumeGenerating: (root: string, projectId: string) => ipcRenderer.invoke('gen:resume', root, projectId),
  appendChat: (root: string, message: unknown) => ipcRenderer.invoke('chat:append', root, message),
  loadChat: (root: string) => ipcRenderer.invoke('chat:load', root),
  takeFile: (root: string, name: string, from: string | Uint8Array) => ipcRenderer.invoke('project:takeFile', root, name, from),
  saveCover: (root: string, bytes: Uint8Array) => ipcRenderer.invoke('project:saveCover', root, bytes),
  loadCover: (root: string) => ipcRenderer.invoke('project:cover', root),
  getProjectWorker: (root: string) => ipcRenderer.invoke('project:getWorker', root),
  madeFrom: (root: string, file: string) => ipcRenderer.invoke('project:madeFrom', root, file),
  loadSpending: (root: string) => ipcRenderer.invoke('project:spending', root),
  saveRecords: (root: string, records: unknown) => ipcRenderer.invoke('project:saveRecords', root, records),
  madeFiles: (root: string) => ipcRenderer.invoke('project:madeFiles', root),
  reviews: (root: string) => ipcRenderer.invoke('project:reviews', root),
  clipStates: (root: string) => ipcRenderer.invoke('project:clipStates', root),
  points: (root: string) => ipcRenderer.invoke('project:points', root),
  forgetPoint: (root: string, id: string) => ipcRenderer.invoke('project:forgetPoint', root, id),
  loadRecords: (root: string) => ipcRenderer.invoke('project:loadRecords', root),
  projectName: (root: string) => ipcRenderer.invoke('project:name', root),
  setProjectName: (root: string, name: string) => ipcRenderer.invoke('project:setName', root, name),
  setProjectWorker: (root: string, worker: string) => ipcRenderer.invoke('project:setWorker', root, worker),
  pictureOf: (box: unknown) => ipcRenderer.invoke('window:picture', box),
  openLink: (href: string, here = false) => ipcRenderer.invoke('link:open', href, here),
  onWindowRequest: (listener: (id: string, request: unknown) => void) => {
    const handler = (_event: unknown, id: string, request: unknown): void => listener(id, request)
    ipcRenderer.on('window:request', handler)
    return () => ipcRenderer.removeListener('window:request', handler)
  },
  replyWindow: (id: string, bytes: Uint8Array | null, error: string | null) => ipcRenderer.invoke('window:reply', id, bytes, error),
  onAgentEvent: (listener: (event: unknown) => void) => {
    const handler = (_event: unknown, payload: unknown): void => listener(payload)
    ipcRenderer.on('agent:event', handler)
    return () => ipcRenderer.removeListener('agent:event', handler)
  },
})
