import type { ClipState, ReviewRecord } from '../../shared/review.js'
import type { Point } from '../../shared/pointed-out.js'
import type { Maker } from '../../shared/edit-version.js'
import type { WindowRequest } from '../../shared/window-request.js'
import type { AgentStatus, ListedAgent, Program } from '../../shared/agents.js'
import type { AskUser } from '../../shared/ask-user.js'
import type { ChatMessage, CrewMember, Spending, Step, Task } from '../../shared/workspace/records.js'
import type { Breakdown } from '../../shared/workspace/breakdown.js'
import type { Release } from '../../shared/release.js'
import type { Settings, Software } from '../../shared/settings.js'
import type { DraftEditor, Editor, EditPlan, Joined, SoundApart } from '../../shared/edit-plan.js'
import type { ExportTarget } from '../../shared/export-plan.js'
import type { ProjectOpenResult, ProjectProblem } from '../../shared/project-problem.js'
import type { PhysicsReport, Waiver } from '../../shared/physics.js'
import type { PhysicsInput, Prefab, SceneBundle, SceneFile } from '../../shared/scene-file.js'
import type { LinkedFile, MadeFile, OwnRecord } from '../../shared/made-files.js'
import type { Sound } from '../../shared/sound.js'
import type { SubtitleLine } from '../../shared/subtitles.js'
import type { OutsideState, OutsideTool } from '../../shared/outside-tools.js'
import type { World } from '../../shared/world.js'
import type { IntentOperation } from '../../shared/operations.js'

export type AppSettings = Settings

interface ForeLensBridge {
  version: number
  // The version of ForeLens running, and the one published last; null while none is.
  appVersion(): Promise<string>
  latestRelease(): Promise<Release | null>
  // The macOS menu bar's About was chosen.
  onShowAbout(listener: () => void): () => void
  getSettings(): Promise<AppSettings>
  setSettings(settings: AppSettings): Promise<AppSettings>
  // The project folder open in the main process, or why the remembered one could not be opened.
  getProjectState(): Promise<{ root: string | null; problem: ProjectProblem | null }>
  // The open folder's picture format and world, and the one scene of a folder made before scenes were listed.
  getProjectStart(): Promise<{ format: Pick<SceneBundle, 'fps' | 'width' | 'height' | 'world'>; scene: SceneBundle | null }>
  // A file of the open project folder, a change to its scenes or models, and the folder watched for them.
  readProjectFile(root: string, file: string): Promise<Uint8Array>
  // A scene's own file in the project folder, made empty when missing, and read back.
  addScene(root: string, id: string, place: { id: string; name: string } | null): Promise<void>
  sceneBundle(id: string): Promise<SceneBundle>
  watchProject(root: string | null): Promise<void>
  onProjectChanged(listener: () => void): () => void
  // The coding agents of the user's own that the crew works through, their runs and streamed replies: Claude Code, Codex
  // and those of the Agent Client Protocol registry.
  listAgents(): Promise<ListedAgent[]>
  agentStatus(program: Program): Promise<AgentStatus>
  // Installs an agent or signs in to it; resolves when it is through, rejects with what went wrong.
  prepareProgram(program: Program, step: 'install' | 'login', method?: string): Promise<void>
  // The model an agent of the registry works with from its next turn on, out of those it offers.
  pickAgentModel(id: string, value: string): Promise<void>
  // Opens the agent's own screen in a terminal window; resolves when the user has left it.
  openAgentTerminal(id: string): Promise<void>
  runAgent(run: {
    runId: string
    program: Program
    projectId: string
    agentId: string
    root: string | null
    instructions: string
    message: string
    history: string
    crew: CrewMember[]
    director: boolean
    reportTo?: Task['reportTo']
  }): Promise<void>
  // A message for an agent in the middle of its turn, which it reads at its next step; resolves to whether it was taken.
  sayToAgent(runId: string, text: string): Promise<boolean>
  stopAgent(runId: string): Promise<void>
  // The user's answers to a card of questions an agent asked.
  // The card's message with the answers in it; resolves to whether anybody took them.
  answerAgent(root: string | null, message: ChatMessage): Promise<boolean>
  // The chat with each agent, kept in the project folder as one JSONL file per agent.
  // Goes on waiting for the generations the project was closed in the middle of; their reports come as agent events.
  resumeGenerating(root: string, projectId: string): Promise<void>
  appendChat(root: string, message: ChatMessage): Promise<void>
  loadChat(root: string): Promise<ChatMessage[]>
  // Who does the project's work, kept in the project folder.
  getProjectWorker(root: string): Promise<AppSettings['worker']>
  // The project's scenes, script, asset list, crew and tasks, kept in the project folder.
  saveRecords(root: string, records: unknown): Promise<void>
  // Every picture, video, sound and 3D model the agents made in the project, the newest first.
  madeFiles(root: string): Promise<MadeFile[]>
  // How every review of the film stands, in the order of the stages.
  reviews(root: string): Promise<ReviewRecord[]>
  // What the user said in a chat that the film has to hold to, and one of it taken off.
  // The clips somebody still looks at, or found something severe in.
  clipStates(root: string): Promise<ClipState[]>
  points(root: string): Promise<Point[]>
  forgetPoint(root: string, id: string): Promise<void>
  loadRecords(root: string): Promise<unknown>
  // What the project used: every agent call and generation, newest first.
  loadSpending(root: string): Promise<Spending[]>
  // The picture on the project's home page card.
  saveCover(root: string, bytes: Uint8Array): Promise<void>
  loadCover(root: string): Promise<Uint8Array | null>
  // What the user calls the project; its folder's name until they change it, which leaves the folder as it is. Setting it
  // resolves to the name it goes by from then on.
  projectName(root: string): Promise<string>
  setProjectName(root: string, name: string): Promise<string>
  // The amount in US dollars after which the user is asked before another generation; null: never.
  setProjectWorker(root: string, worker: NonNullable<AppSettings['worker']>): Promise<void>
  // Opens a link from the chat outside the app window.
  takeFile(root: string, name: string, from: string | Uint8Array): Promise<{ path: string; url: string }>
  // With `here`, a file the window can show itself comes back instead of being opened elsewhere.
  // What the window shows inside a box of it, as a JPEG.
  pictureOf(box: { x: number; y: number; width: number; height: number }): Promise<Uint8Array<ArrayBuffer>>
  openLink(href: string): Promise<string | null>
  openLink(href: string, here: boolean): Promise<string | LinkedFile | OwnRecord | null>
  // The files of the project a generated file is made from.
  madeFrom(root: string, file: string): Promise<string[]>
  onAgentEvent(
    listener: (
      event:
        | { runId: string; kind: 'delta'; text: string }
        | { runId: string; kind: 'done'; text: string }
        | { runId: string; kind: 'error'; message: string }
        | { runId: string; kind: 'ask'; projectId: string; agentId: string; callId: string; card: AskUser }
        | { runId: string; kind: 'thinking'; text: string }
        | { runId: string; kind: 'heard' }
        | { runId: string; kind: 'tool'; tool: string | null }
        | { runId: string; kind: 'assign'; agent: string; title: string; task: string }
        | { runId: string; kind: 'crew'; add: CrewMember[]; remove: string[] }
        | { runId: string; kind: 'stopWork'; taskIds: string[]; by: string; why: string }
        | { runId: string; kind: 'steps'; steps: Step[] }
        | { runId: string; kind: 'checked'; projectId: string; title: string; holds: boolean }
        | { runId: string; kind: 'plan'; projectId: string; plan: Breakdown }
        | {
            runId: string
            kind: 'background'
            projectId: string
            agentId: string
            title: string
            state: 'started' | 'done' | 'failed' | 'stopped' | 'cut'
            report: string
            reportTo?: Task['reportTo'] | null
            for?: { scene?: string; scenes: string[] }
            forAgent?: true
          }
        | { runId: string; kind: 'backgroundProgress'; projectId: string; said: string; tool: string | null }
        | { runId: string; kind: 'outOfDate'; root: string; files: string[]; is: boolean; rows: Step[] }
        | {
            runId: string
            kind: 'library'
            root: string
            url: string
            title: string
            shows?: string
            inUse?: boolean
            scenes?: string[]
            base?: true
            state?: string
            out?: string[]
          }
        | { runId: string; kind: 'realVideo'; root: string; sceneId: string; url: string | null }
        | { runId: string; kind: 'subtitles'; root: string; sceneId: string; lines: SubtitleLine[] },
    ) => void,
  ): () => void
  // Work the main process asks the window for (recording and joining video), answered with the file's bytes.
  onWindowRequest(listener: (id: string, request: WindowRequest) => void): () => void
  replyWindow(id: string, bytes: Uint8Array | null, error: string | null): Promise<void>
  // What in a scene breaks the rules of the project's world.
  checkPhysics(scene: PhysicsInput): Promise<PhysicsReport>
  // Changes the user makes to the project folder at `root`, which has to be the open one.
  addWaiver(root: string, sceneId: string, waiver: Waiver): Promise<void>
  removeWaiver(root: string, sceneId: string, waiverId: string): Promise<void>
  applyOperation(root: string, sceneId: string, op: IntentOperation): Promise<void>
  setShotMaker(root: string, sceneId: string, cutId: string, shotId: string, maker: Maker): Promise<void>
  savePictureSize(root: string, width: number, height: number): Promise<void>
  saveWorld(root: string, world: World): Promise<void>
  getAudio(file: string): Promise<Uint8Array>
  // A line read out by the computer's own voice.
  getVoice(line: Pick<Sound, 'text' | 'speaker' | 'voice'>): Promise<Uint8Array>
  // Serves an agent's page apart from the window; resolves to the address the frame loads it from. Pages with the same
  // key share what they store.
  showPage(key: string, html: string, file?: string): Promise<string>
  // root is the folder of the project the export started in; null asks where to save. `srt`: its subtitles, saved beside
  // it under the same name. Resolves to null when cancelled.
  saveExport(root: string | null, target: ExportTarget, bytes: Uint8Array, srt: string | null): Promise<string | null>
  // Saves the film as a project of an editing program, a folder with every file it uses; for 剪映 and CapCut among their
  // own drafts. Resolves to what there is to open, or null when cancelled.
  saveEdit(root: string | null, editor: Editor, plan: EditPlan): Promise<string | null>
  // The sound of a clip in parts, as files of the project; null without the key.
  soundApart(root: string, wav: Uint8Array, spoken: boolean): Promise<SoundApart | null>
  // Which of 剪映 and CapCut keep their drafts on this computer.
  draftEditors(): Promise<DraftEditor[]>
  // How the finished videos of a project were put together, as far as it was noted.
  joinedFiles(root: string): Promise<Record<string, Joined>>
  // Shows a file exported in this run in the system's file manager.
  showExport(file: string): Promise<void>
  // Ask for a name and a place in a save dialog and create the project as a new folder there, in place; null when the
  // The folder a new project goes in, picked or made by the user, and whether it can take a project.
  pickProjectFolder(): Promise<{ path: string; problem: 'notEmpty' | 'alreadyProject' | null } | null>
  // A new project in that folder, opened at once.
  createProject(path: string): Promise<ProjectOpenResult>
  // The sample's scenes as a new project folder of the user's own, opened at once.
  createFromSample(title: string, scenes: { scene: SceneFile; prefabs: Record<string, Prefab> }[]): Promise<ProjectOpenResult>
  // The gateway key, kept encrypted by the main process; the window only learns its last four characters,
  // or null when none is saved.
  gatewayKeyEnd(): Promise<string | null>
  setGatewayKey(key: string): Promise<void>
  // The programs and services of others the crew may use: those of one project, or with null those for every project.
  outsideTools(root: string | null): Promise<OutsideTool[]>
  // What a tool's own page gives to set it up; resolves to false when nothing can be read from it.
  addOutsideTools(root: string | null, pasted: string): Promise<boolean>
  removeOutsideTool(id: string): Promise<void>
  askAgainForOutsideTool(id: string): Promise<void>
  // The other software on this computer the crew operates without asking.
  allowedSoftware(): Promise<Software[]>
  askAgainForSoftware(id: string): Promise<void>
  // The folders and files outside the projects the crew uses without asking.
  allowedFiles(): Promise<string[]>
  askAgainForFiles(path: string): Promise<void>
  checkOutsideTool(id: string): Promise<OutsideState>
  // Opens the service's own page in the browser and waits for the user to come back from it.
  signInToOutsideTool(id: string): Promise<OutsideState>
  // A project folder created or opened before, from the home page's cards.
  openProjectAt(root: string): Promise<ProjectOpenResult>
  // The window moved to the sample or a project that lives in memory: the folder project closes and is forgotten.
  closeProject(): Promise<void>
  // Goes back to a project folder opened earlier in this run.
  reopenProject(root: string): Promise<ProjectOpenResult>
  // Shown by the system only while the window is not in front; resolves to whether it was shown.
  notify(note: { id: string; title: string; body: string }): Promise<boolean>
  onNotificationOpen(listener: (id: string) => void): () => void
  pathForFile(file: File): string
}

// globalThis: code that is only computed, as in the unit tests, loads this without a window.
export const bridge = (globalThis as unknown as { forelens: ForeLensBridge }).forelens

// An error from the main process without the wrapper Electron adds around it.
export const messageOf = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
