import { dirname, join, relative, resolve, sep } from 'node:path'
import type { AgentEvent } from './agent-run.js'
import { agentStatus, prepareProgram } from './agent-programs.js'
import { agentWorkdir, answerAsk, followTask, runAgent, stillAsked } from './agent-runner.js'
import { handBackJobs, sayToAgent, stopAgent, stopAgents } from './agent-work.js'
import { listAgents, openInTerminal, pickModel } from './acp-agents.js'
import { waitingTasks } from './gateway.js'
import { latestRelease } from './release.js'
import { goesOnTranslated } from './wrong-chip.js'
import { loadSpending } from './spending.js'
import { joinedFiles, madeFrom } from './made-by.js'
import { draftsFolder } from './edit-files/jianying.js'
import { saveEdit } from './edit-files/save.js'
import { DRAFT_EDITORS, EDITORS, isDraftEditor } from '../shared/edit-plan.js'
import { ownRecord, sameHere } from './own-records.js'
import { loadGatewayKey, saveGatewayKey } from './gateway-key.js'
import { soundApart } from './sound-apart.js'
import { viewedAs, type LinkedFile, type OwnRecord } from '../shared/made-files.js'
import { clipStates } from './clip-states.js'
import { reviewsOf } from './film-review.js'
import { forgetPoint, pointsOf } from './pointed-out.js'
import { addressOf, chatWithFiles, madeFiles, takeFile } from './given-files.js'
import { MAKERS } from '../shared/edit-version.js'
import { photographPage, photographWhole, serveShotPages } from './shot-pages.js'
import { askWindow, MEDIA_SCHEME, serveProjectMedia } from './project-media.js'
import type { Studio } from './studio.js'
import { textFor } from './text.js'
import { ComputerUse } from './computer-use.js'
import { OutsideFiles } from './outside-files.js'
import { OutsideTools } from './outside-tools.js'
import { loadOutsideTools, saveOutsideTools } from './outside-tools-kept.js'
import { readServers } from '../shared/outside-tools.js'
import { fromSample, PrefabSchema, SceneFileSchema } from '../shared/scene-file.js'
import { BUILT_IN_PREFABS } from '../shared/builtin-prefabs.js'
import { readingSample } from '../shared/samples/reading.js'
import { writeJsonAtomic } from './project-store.js'
import { addScene } from './scene-store.js'
import {
  appendChat,
  loadChat,
  loadCover,
  loadProjectName,
  loadProjectWorker,
  loadRecords,
  rewriteAnswer,
  saveCover,
  saveProjectName,
  saveProjectWorker,
  saveRecords,
} from './chat-log.js'
import { ChatMessageSchema, CrewMemberSchema, ReportToSchema } from '../shared/workspace/records.js'
import { app, BrowserWindow, desktopCapturer, dialog, ipcMain, nativeTheme, Notification, shell, systemPreferences } from 'electron'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { WorkerSchema } from '../shared/agents.js'
import { exportFileName, ExportTargetSchema } from '../shared/export-plan.js'
import type { PhysicsReport } from '../shared/physics.js'
import type { ProjectOpenResult, ProjectProblem } from '../shared/project-problem.js'
import type { PhysicsInput, SceneBundle } from '../shared/scene-file.js'
import { forgetPages, serveAgentPages, staysPut, trackPages } from './agent-pages.js'
import { setAppMenu } from './menu.js'
import { saveFilm } from './project-store.js'
import { checkPhysics } from './physics-check.js'
import { ProjectHost, SCENE_ID } from './project-host.js'
import { speak, SpokenLineSchema } from './voice.js'
import { loadSettings, projectsBase, saveSettings, SettingsSchema, type Settings } from './settings.js'

// The built-in white models in the project's world/prefabs; a model the project already has keeps its own file.
function placeBuiltIns(root: string): void {
  for (const [name, prefab] of Object.entries(BUILT_IN_PREFABS)) {
    const file = join(root, 'world', 'prefabs', `${name}.json`)
    if (existsSync(file)) continue
    mkdirSync(dirname(file), { recursive: true })
    writeJsonAtomic(file, PrefabSchema.parse(prefab))
  }
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    title: 'ForeLens',
    // macOS writes a window's title beside its buttons; the page draws the bar with the title in the middle (#titlebar).
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hidden' as const } : {}),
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

// Two copies running at once would write over each other's records of a project: a second start shows the window there is.
const first = app.requestSingleInstanceLock()
if (!first) app.quit()
app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows()
  if (win?.isMinimized()) win.restore()
  win?.focus()
})

void app.whenReady().then(() => {
  if (!first) return
  const dir = app.getPath('userData')
  nativeTheme.themeSource = loadSettings(dir).theme
  setAppMenu(loadSettings(dir).language)
  ipcMain.handle('app:version', () => app.getVersion())
  ipcMain.handle('app:latest', () => latestRelease(app.getVersion()))
  ipcMain.handle('settings:get', (): Settings => loadSettings(dir))
  ipcMain.handle('settings:set', (_event, next: unknown): Settings => {
    // The window sets these three; the rest is the main process's to record, never the window's copy.
    const { language, theme, setupDone } = SettingsSchema.parse(next)
    saveSettings(dir, { ...loadSettings(dir), language, theme, setupDone })
    const saved = loadSettings(dir)
    nativeTheme.themeSource = saved.theme
    setAppMenu(saved.language)
    return saved
  })

  serveAgentPages(() => host.state().root)
  const host = new ProjectHost(dir)
  host.start()
  serveProjectMedia(() => host.state().root)
  serveShotPages(() => host.state().root)
  let windowContents: Electron.WebContents | null = null
  const text: Studio['text'] = (key, values = {}) =>
    textFor(loadSettings(dir).language)(key).replace(/\{(\w+)(?:, number)?\}/g, (hole, name: string) => String(values[name] ?? hole))
  const outside = new OutsideTools({
    load: () => loadOutsideTools(dir),
    save: (tools) => saveOutsideTools(dir, tools),
    open: (address) => void shell.openExternal(address),
    text,
  })
  const driver = app.isPackaged ? join(process.resourcesPath, 'cua-driver/cua-driver') : join(app.getAppPath(), 'vendor/cua-driver/cua-driver')
  const computer = new ComputerUse({
    program: process.platform === 'darwin' && existsSync(driver) ? driver : null,
    dir,
    always: () => loadSettings(dir).software,
    setAlways: (software) => saveSettings(dir, { ...loadSettings(dir), software }),
    // Each of these puts ForeLens in the system's list; the page with the switch is opened for the one macOS does not ask about itself.
    permit: ({ accessibility, screen }) => {
      if (accessibility) systemPreferences.isTrustedAccessibilityClient(true)
      if (!screen) return
      void desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).catch(() => undefined)
      void shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture')
    },
    text,
  })
  const outsideFiles = new OutsideFiles({
    home: app.getPath('home'),
    always: () => loadSettings(dir).files,
    setAlways: (files) => saveSettings(dir, { ...loadSettings(dir), files }),
    text,
  })
  const studio: Studio = {
    bundle: (root, sceneId) => {
      if (host.state().root !== root) throw new Error('this project is not the one open in the window; open it to check its scenes')
      // A path would reach a copy in another folder, which would be read with this film's own prefabs, models and settings.
      if (/[\\/]/.test(sceneId))
        throw new Error(
          `${sceneId} is a path; give the id of a scene of this film, the name of its folder in scenes/. A copy kept anywhere else can be neither checked nor recorded: make the change in the scene itself, with its scene.json as it was kept in versions/<scene id>/ to go back to.`,
        )
      return host.project().bundle(sceneId)
    },
    sceneExample: () => JSON.stringify(fromSample(readingSample()).file, null, 1),
    window: (request) => askWindow(() => windowContents, request),
    photographPage,
    photographWhole,
    gatewayKey: () => loadGatewayKey(dir),
    speak: (root, line) => speak(join(dir, 'voices'), root, line),
    text,
    outside,
    computer,
    outsideFiles,
    addToLibrary: (root, { file, ...rest }) =>
      windowContents?.send('agent:event', { runId: '', kind: 'library', root, url: addressOf(root, join(root, file)), ...rest }),
    outOfDate: (root, files, is, rows = []) => windowContents?.send('agent:event', { runId: '', kind: 'outOfDate', root, files, is, rows }),
    writeSubtitles: (root, sceneId, lines) => windowContents?.send('agent:event', { runId: '', kind: 'subtitles', root, sceneId, lines }),
    realVideo: (root, sceneId, file) =>
      windowContents?.send('agent:event', { runId: '', kind: 'realVideo', root, sceneId, url: file && `${MEDIA_SCHEME}://project/${file}` }),
  }
  const pickFolder = async (
    sender: Electron.WebContents,
    properties: NonNullable<Electron.OpenDialogOptions['properties']>,
    defaultPath?: string,
  ): Promise<string | null> => {
    const picked = await dialog.showOpenDialog(BrowserWindow.fromWebContents(sender)!, { properties, ...(defaultPath ? { defaultPath } : {}) })
    return picked.canceled ? null : (picked.filePaths[0] ?? null)
  }
  const opened = (problem: ProjectProblem | null): ProjectOpenResult => (problem ? { problem } : { root: host.state().root! })
  app.on('will-quit', () => {
    stopAgents()
    outside.closeAll()
    computer.close()
    host.dispose()
  })
  ipcMain.handle('agent:status', (_event, program: unknown) => agentStatus(WorkerSchema.parse(program)))
  ipcMain.handle('agent:list', () => listAgents())
  ipcMain.handle('agent:pickModel', (_event, id: unknown, value: unknown) => pickModel(WorkerSchema.parse(id), z.string().parse(value)))
  ipcMain.handle('agent:openTerminal', (_event, id: unknown) => openInTerminal(WorkerSchema.parse(id)))
  ipcMain.handle('agent:prepare', (_event, program: unknown, step: unknown, method: unknown) =>
    prepareProgram(WorkerSchema.parse(program), z.enum(['install', 'login']).parse(step), z.string().optional().parse(method)),
  )
  ipcMain.handle('agent:run', async (event, raw: unknown) => {
    windowContents = event.sender
    const r = z
      .object({
        runId: z.string(),
        program: WorkerSchema,
        projectId: z.string(),
        agentId: z.string(),
        root: z.string().nullable(),
        instructions: z.string(),
        message: z.string(),
        history: z.string(),
        crew: z.array(CrewMemberSchema),
        director: z.boolean(),
        reportTo: ReportToSchema.optional(),
      })
      .parse(raw)
    // A project kept in a folder is the agent's working folder; one kept in memory gets a folder of its own.
    const cwd = r.root ?? agentWorkdir(loadSettings(dir).projectsDir!, r.projectId)
    void runAgent(
      {
        text: studio.text,
        runId: r.runId,
        program: r.program,
        cwd,
        agentId: r.agentId,
        instructions: r.instructions,
        message: r.message,
        history: r.history,
        projectId: r.projectId,
        crew: r.crew,
        director: r.director,
        reportTo: r.reportTo,
        ...(r.root ? { studio } : {}),
      },
      (e) => {
        if (!event.sender.isDestroyed()) event.sender.send('agent:event', e)
      },
    )
  })
  // Goes on waiting for the generations a project was closed in the middle of.
  ipcMain.handle('gen:resume', (event, rawRoot: unknown, projectId: unknown) => {
    const root = z.string().parse(rawRoot)
    const run = { cwd: root, projectId: z.string().parse(projectId) }
    const emit = (e: AgentEvent): void => {
      if (!event.sender.isDestroyed()) event.sender.send('agent:event', e)
    }
    windowContents = event.sender
    handBackJobs(run, studio.text, emit)
    const waiting = waitingTasks(root)
    const key = waiting.length > 0 ? loadGatewayKey(dir) : null
    if (!key) return
    for (const task of waiting) followTask(run, key, task, studio, emit)
  })
  ipcMain.handle('chat:append', (_event, root: unknown, message: unknown) => appendChat(z.string().parse(root), ChatMessageSchema.parse(message)))
  ipcMain.handle('chat:load', (_event, root: unknown) => chatWithFiles(z.string().parse(root)).then(stillAsked))
  ipcMain.handle('project:takeFile', (_event, root: unknown, name: unknown, from: unknown) =>
    takeFile(z.string().parse(root), z.string().min(1).parse(name), z.union([z.string().min(1), z.instanceof(Uint8Array)]).parse(from)),
  )
  ipcMain.handle('project:saveRecords', (_event, root: unknown, records: unknown) => saveRecords(z.string().parse(root), records))
  ipcMain.handle('project:madeFiles', (_event, root: unknown) => madeFiles(z.string().parse(root)))
  ipcMain.handle('project:reviews', (_event, root: unknown) => reviewsOf(z.string().parse(root)))
  ipcMain.handle('project:clipStates', (_event, root: unknown) => clipStates(z.string().parse(root)))
  ipcMain.handle('project:points', (_event, root: unknown) => pointsOf(z.string().parse(root)))
  ipcMain.handle('project:forgetPoint', (_event, root: unknown, id: unknown) => forgetPoint(z.string().parse(root), z.string().parse(id)))
  ipcMain.handle('project:loadRecords', (_event, root: unknown) => loadRecords(z.string().parse(root)))
  ipcMain.handle('project:spending', (_event, root: unknown) => loadSpending(z.string().parse(root)))
  ipcMain.handle('project:saveCover', (_event, root: unknown, bytes: unknown) => saveCover(z.string().parse(root), z.instanceof(Uint8Array).parse(bytes)))
  ipcMain.handle('project:cover', (_event, root: unknown) => loadCover(z.string().parse(root)))
  // A project without an agent of its own (the sample just made into one, or a project from before they had one) takes
  // the one picked last and keeps it.
  ipcMain.handle('project:getWorker', (_event, rawRoot: unknown) => {
    const root = z.string().parse(rawRoot)
    const own = loadProjectWorker(root)
    const last = loadSettings(dir).worker
    if (!own && last) saveProjectWorker(root, last)
    return own ?? last
  })
  ipcMain.handle('project:name', (_event, root: unknown) => loadProjectName(z.string().parse(root)))
  // Resolves to the name the project goes by from now on: its folder's when none was typed.
  ipcMain.handle('project:setName', (_event, root: unknown, name: unknown) => saveProjectName(z.string().parse(root), z.string().parse(name)))
  ipcMain.handle('project:setWorker', (_event, root: unknown, rawWorker: unknown) => {
    const worker = WorkerSchema.parse(rawWorker)
    saveProjectWorker(z.string().parse(root), worker)
    saveSettings(dir, { ...loadSettings(dir), worker })
  })
  // The user's answer to a card, kept with its message. Resolves to whether the agent was still waiting for it.
  ipcMain.handle('agent:answer', (_event, rawRoot: unknown, rawMessage: unknown) => {
    const root = z.string().nullable().parse(rawRoot)
    const message = ChatMessageSchema.parse(rawMessage)
    if (root) rewriteAnswer(root, message)
    return answerAsk(message.ask!.callId, message.ask!.answers!)
  })
  ipcMain.handle('agent:say', (_event, runId: unknown, text: unknown) => sayToAgent(z.string().parse(runId), z.string().parse(text)))
  ipcMain.handle('agent:stop', (_event, runId: unknown) => stopAgent(z.string().parse(runId)))
  ipcMain.handle('project:state', () => host.state())
  // A link in the chat: web pages open in the user's browser; the project folder itself opens in Finder. With
  // `here`, a picture, video, sound or text of the project is handed back for the window to show, where notes can be made
  // on it. Any other document opens in the program the system picks, and any other file is shown in Finder. Only what is
  // in the project folder and what the user gave the crew in the chat is opened. Resolves to why nothing opened, as an
  // interface message key, or null.
  ipcMain.handle('window:picture', async (event, raw: unknown): Promise<Uint8Array> => {
    const box = z.object({ x: z.number(), y: z.number(), width: z.number().positive(), height: z.number().positive() }).parse(raw)
    const zoom = event.sender.getZoomFactor()
    const picture = await event.sender.capturePage({
      x: Math.round(box.x * zoom),
      y: Math.round(box.y * zoom),
      width: Math.round(box.width * zoom),
      height: Math.round(box.height * zoom),
    })
    return picture.toJPEG(95)
  })
  ipcMain.handle('link:open', async (_event, raw: unknown, here: unknown): Promise<string | LinkedFile | OwnRecord | null> => {
    const href = z.string().parse(raw)
    if (/^https?:\/\//i.test(href)) return shell.openExternal(href).then(() => null)
    const root = host.state().root
    if (!root) return 'link.outside'
    // The same name can be written with composed or decomposed characters.
    const full = resolve(root, decodeURIComponent(href.replace(/^file:\/\//i, '').replace(/#.*$/, ''))).normalize()
    // Agents name a line after the path: notes.md:63 or notes.md#L63.
    const named = existsSync(full) ? null : /:(\d+)(?::\d+)?$/.exec(full)
    const asked = named ? full.slice(0, named.index) : full
    const line = Number(named?.[1] ?? /#L(\d+)/.exec(href)?.[1] ?? 0)
    // A link to where a given file was opens the one kept in the project.
    const given = loadChat(root).flatMap((m) => m.attachments)
    const own = here === true && ownRecord(root, relative(root.normalize(), asked), line)
    if (own && typeof own !== 'string') return own
    const found = own ? resolve(root, own).normalize() : (given.find((a) => a.original?.normalize() === asked)?.path?.normalize() ?? asked)
    const known = [root.normalize(), ...given.flatMap((a) => (a.path ? [a.path.normalize()] : []))]
    const path = known.some((from) => found === from || found.startsWith(from + sep)) ? found : sameHere(root.normalize(), found)
    if (!path) return 'link.outside'
    if (!existsSync(path)) return 'link.missing'
    const shown = path.startsWith(root.normalize() + sep) && statSync(path).isFile() && viewedAs(relative(root.normalize(), path).split(sep).join('/'))
    if (here === true && shown && (shown !== 'text' || statSync(path).size < 2_000_000)) {
      return {
        path: relative(root.normalize(), path).split(sep).join('/'),
        ...(line ? { line } : {}),
        ...(shown === 'text' ? { text: readFileSync(path, 'utf8') } : {}),
      }
    }
    if (path === root.normalize() || /\.(mp4|mov|webm|m4v|wav|mp3|m4a|aac|ogg|flac|png|jpe?g|gif|webp|heic|pdf|docx?|md|txt)$/i.test(path))
      return (await shell.openPath(path)) ? 'link.failed' : null
    shell.showItemInFolder(path)
    return null
  })
  // A scene of its own for each scene the director breaks the story into: an empty 3D space at scenes/<id>/scene.json, sharing its place with the scenes played there too,
  // with the built-in white models (people, furniture, buildings and everyday things) in world/prefabs for the agents to place.
  ipcMain.handle('project:addScene', (_event, rawRoot: unknown, rawId: unknown, rawPlace: unknown) => {
    const root = z.string().parse(rawRoot)
    const id = z.string().regex(/^[A-Za-z0-9_-]+$/)
    placeBuiltIns(root)
    addScene(
      root,
      id.parse(rawId),
      z
        .object({ id, name: z.string().min(1) })
        .nullable()
        .parse(rawPlace),
    )
  })
  ipcMain.handle('project:madeFrom', (_event, root: unknown, file: unknown) => madeFrom(z.string().parse(root), z.string().parse(file)))
  ipcMain.handle('project:sceneBundle', (_event, id: unknown): SceneBundle => host.project().bundle(z.string().parse(id)))
  // A file of the open project folder, such as a model an agent made; nothing outside the folder is read.
  ipcMain.handle('project:joinedFiles', (_event, root: unknown) => joinedFiles(z.string().parse(root)))
  ipcMain.handle('project:readFile', (_event, rawRoot: unknown, rawFile: unknown): Uint8Array => {
    const root = resolve(z.string().parse(rawRoot))
    const file = resolve(root, z.string().parse(rawFile))
    if (!file.startsWith(root + sep)) throw new Error(`not in the project folder: ${String(rawFile)}`)
    return new Uint8Array(readFileSync(file))
  })
  // Tells the window when an agent changes the project's scenes or models, so the 3D view shows the change. The
  // folders are checked once a second by file times: fs.watch fails with EMFILE on a machine whose file-watch
  // resources other programs have used up, and these folders hold only a few files.
  let polling: NodeJS.Timeout | null = null
  ipcMain.handle('project:watch', (event, rawRoot: unknown) => {
    if (polling) clearInterval(polling)
    polling = null
    if (typeof rawRoot !== 'string') return
    const stamp = (dir: string): string => {
      if (!existsSync(dir)) return ''
      return readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => {
          const file = join(e.parentPath, e.name)
          return `${file}:${statSync(file).mtimeMs}`
        })
        .sort()
        .join('|')
    }
    const now = (): string => ['scenes', 'world', 'models'].map((dir) => stamp(join(rawRoot, dir))).join('#')
    let last = now()
    polling = setInterval(() => {
      if (event.sender.isDestroyed()) return void (polling && clearInterval(polling))
      try {
        const next = now()
        if (next !== last) event.sender.send('project:changed')
        last = next
      } catch (err) {
        console.error(`could not check ${rawRoot} for changes:`, err)
      }
    }, 1000)
  })
  ipcMain.handle('project:start', () => {
    const project = host.project()
    return { format: project.format(), scene: project.has(SCENE_ID) ? project.bundle(SCENE_ID) : null }
  })
  ipcMain.handle(
    'project:voice',
    async (_event, line: unknown): Promise<Uint8Array> =>
      new Uint8Array(await readFile(await speak(join(dir, 'voices'), host.state().root, SpokenLineSchema.parse(line)))),
  )
  ipcMain.handle('project:audio', (_event, file: unknown): Uint8Array => host.project().audio(z.string().parse(file)))
  // Every scene the window shows is checked here, where the agents' changes are checked too.
  ipcMain.handle('physics:check', (_event, scene: PhysicsInput): PhysicsReport => checkPhysics(scene))
  ipcMain.handle('project:addWaiver', (_event, root: unknown, sceneId: unknown, waiver: unknown) => host.addWaiver(root, z.string().parse(sceneId), waiver))
  ipcMain.handle('project:removeWaiver', (_event, root: unknown, sceneId: unknown, waiverId: unknown) =>
    host.removeWaiver(root, z.string().parse(sceneId), z.string().parse(waiverId)),
  )
  ipcMain.handle('project:setShotMaker', (_event, root: unknown, ...shot: unknown[]) =>
    host.setShotMaker(root, ...z.tuple([z.string(), z.string(), z.string(), z.enum(MAKERS)]).parse(shot)),
  )
  ipcMain.handle('project:applyOperation', (_event, root: unknown, sceneId: unknown, op: unknown) => host.applyOperation(root, z.string().parse(sceneId), op))
  ipcMain.handle('project:savePictureSize', (_event, root: unknown, width: unknown, height: unknown) =>
    host.savePictureSize(root, z.number().parse(width), z.number().parse(height)),
  )
  ipcMain.handle('project:saveWorld', (_event, root: unknown, world: unknown) => host.saveWorld(root, world))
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
  ipcMain.handle('project:create', (_event, raw: unknown): ProjectOpenResult => {
    const path = z.string().parse(raw)
    const result = opened(host.open(path, true))
    // The director looks for the built-in models before the first scene exists.
    if (!('problem' in result)) placeBuiltIns(path)
    return result
  })
  // The sample as a project of the user's own, in a new folder beside their other projects. Its models are named after
  // their scene, so the same thing can look different from scene to scene and no built-in model is replaced.
  ipcMain.handle('project:createFromSample', (_event, rawTitle: unknown, rawScenes: unknown): ProjectOpenResult => {
    const title = z
      .string()
      .min(1)
      .parse(rawTitle)
      .replace(/[\\/:]/g, ' ')
    const scenes = z.array(z.object({ scene: SceneFileSchema, prefabs: z.record(z.string(), PrefabSchema) })).parse(rawScenes)
    const base = loadSettings(dir).projectsDir!
    let root = join(base, title)
    for (let n = 2; existsSync(root); n++) root = join(base, `${title} ${n}`)
    const result = opened(host.open(root, true))
    if ('problem' in result) return result
    placeBuiltIns(root)
    for (const { scene, prefabs } of scenes) {
      for (const [id, prefab] of Object.entries(prefabs)) writeJsonAtomic(join(root, 'world', 'prefabs', `${scene.id}-${id}.json`), prefab)
      const entities = Object.fromEntries(Object.entries(scene.entities).map(([id, e]) => [id, { ...e, prefab: `${scene.id}-${e.prefab}` }]))
      mkdirSync(join(root, 'scenes', scene.id), { recursive: true })
      writeJsonAtomic(join(root, 'scenes', scene.id, 'scene.json'), { ...scene, entities })
    }
    for (const [name, bytes] of Object.entries(readingSample().audioFiles)) writeFileSync(join(root, 'audio', name), bytes)
    return result
  })
  ipcMain.handle('gateway:end', () => loadGatewayKey(dir)?.slice(-4) ?? null)
  // The programs and services of others the crew may use: `root`, those of one project; null, those for all.
  const RootSchema = z.string().nullable()
  ipcMain.handle('outside:list', (_event, root: unknown) => outside.list(RootSchema.parse(root)))
  ipcMain.handle('outside:add', (_event, root: unknown, pasted: unknown): boolean => {
    const servers = readServers(z.string().parse(pasted))
    if (servers) outside.add(RootSchema.parse(root), servers)
    return servers !== null
  })
  ipcMain.handle('outside:remove', (_event, id: unknown) => outside.remove(z.string().parse(id)))
  ipcMain.handle('outside:askAgain', (_event, id: unknown) => outside.setAlways(z.string().parse(id), false))
  ipcMain.handle('computer:allowed', () => loadSettings(dir).software)
  ipcMain.handle('computer:askAgain', (_event, id: unknown) => computer.askAgain(z.string().parse(id)))
  ipcMain.handle('files:allowed', () => loadSettings(dir).files)
  ipcMain.handle('files:askAgain', (_event, path: unknown) => outsideFiles.askAgain(z.string().parse(path)))
  ipcMain.handle('outside:check', (_event, id: unknown) => outside.check(z.string().parse(id)))
  ipcMain.handle('outside:signIn', (_event, id: unknown) => outside.signIn(z.string().parse(id)))
  ipcMain.handle('gateway:set', (_event, key: unknown) => saveGatewayKey(dir, z.string().parse(key).trim()))
  // A project from the home page's cards: a folder created or opened before, which may have moved since.
  ipcMain.handle('project:openAt', (_event, raw: unknown): ProjectOpenResult => {
    const root = z.string().parse(raw)
    if (!existsSync(join(root, 'project.json'))) return { problem: { code: 'moved', path: root } }
    return opened(host.open(root))
  })
  ipcMain.handle('project:reopen', (_event, root: unknown): ProjectOpenResult => opened(host.reopen(z.string().parse(root))))
  ipcMain.handle('project:close', () => host.close())
  // The files exported in this run: the window may have the system show these, and no other.
  const saved = new Set<string>()
  const remember = (file: string): string => {
    saved.add(file)
    return file
  }
  // A project with a folder saves into its exports/; one without (the sample, a project made on the home page) asks.
  ipcMain.handle('export:save', async (event, root: unknown, target: unknown, bytes: unknown, rawSrt: unknown): Promise<string | null> => {
    if (!(bytes instanceof Uint8Array)) throw new Error('export bytes must be a Uint8Array')
    const srt = z.string().nullable().parse(rawSrt)
    if (typeof root === 'string') return remember(host.saveExport(root, target, bytes, srt))
    const picked = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender)!, {
      defaultPath: exportFileName(ExportTargetSchema.parse(target), new Date()),
    })
    if (picked.canceled || !picked.filePath) return null
    saveFilm(picked.filePath, bytes, srt)
    return remember(picked.filePath)
  })
  ipcMain.handle('export:edit', async (event, rawRoot: unknown, rawEditor: unknown, plan: unknown): Promise<string | null> => {
    const root = z.string().nullable().parse(rawRoot)
    const editor = z.enum(EDITORS).parse(rawEditor)
    let beside = root === null ? '' : host.exportsOf(root)
    if (root === null && !isDraftEditor(editor)) {
      const picked = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, { properties: ['openDirectory', 'createDirectory'] })
      if (picked.canceled || !picked.filePaths[0]) return null
      beside = picked.filePaths[0]
    }
    return remember(await saveEdit(editor, plan, root, beside, app.getPath('home')))
  })
  ipcMain.handle('export:soundApart', (_event, root: unknown, wav: unknown, spoken: unknown) =>
    soundApart(z.string().parse(root), loadGatewayKey(dir), z.custom<Uint8Array>((v) => v instanceof Uint8Array).parse(wav), z.boolean().parse(spoken), text),
  )
  ipcMain.handle('export:draftEditors', () => DRAFT_EDITORS.filter((e) => draftsFolder(e, app.getPath('home'))))
  ipcMain.handle('export:show', (_event, file: unknown) => {
    if (saved.has(z.string().parse(file))) shell.showItemInFolder(file as string)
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
  void goesOnTranslated(textFor(loadSettings(dir).language)).then((goesOn) => (goesOn ? createWindow() : app.quit()))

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
      // Ending a page process a case left behind would count as a crash of the next case's window.
      forgetPages()
      BrowserWindow.getAllWindows().forEach((win) => win.setSize(1440, 900))
    }
  }
})
app.on('window-all-closed', () => app.quit())
