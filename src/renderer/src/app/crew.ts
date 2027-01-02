import type { SceneFile } from '../../../shared/scene-file.js'
import { FILMING_MAX, type Agent, type Attachment } from '../../../shared/workspace/records.js'
import type { Text, Workspace, WorkspaceAction, NewAgent } from './workspace.js'

// The characters of a text as the user sees them: an emoji with a skin tone, a flag or a family is one.
export const graphemes = (value: string): string[] => [...new Intl.Segmenter().segment(value)].map((g) => g.segment)

export const firstGraphemes = (value: string, count: number): string => graphemes(value).slice(0, count).join('')

// The letter on an avatar: the first character of the agent's name.
export const avatarLetter = (agent: Pick<Agent, 'name'>): string => graphemes(agent.name)[0] ?? '?'

// The colour of an avatar; a picture has none of its own.
export const avatarColor = (agent: Pick<Agent, 'avatar'>): string | undefined =>
  agent.avatar.kind === 'color' ? agent.avatar.value : agent.avatar.kind === 'emoji' ? agent.avatar.color : undefined

// The director every project starts with.
export function newDirector(text: Text): Agent {
  return {
    id: 'director',
    name: text('template.director'),
    avatar: { kind: 'color', value: 'blue' },
    template: 'director',
    description: text('templateDescription.director'),
    addedBy: 'default',
    skills: [],
  }
}

// The crew every project starts with: a director, a filming agent and the one who has the places, things and sounds;
// actors come with the script's characters.
export const startingCrew = (text: Text): Agent[] => [
  newDirector(text),
  {
    id: 'filming',
    name: text('template.filming'),
    avatar: { kind: 'color', value: 'orange' },
    template: 'filming',
    description: text('templateDescription.filming'),
    addedBy: 'default',
    skills: [],
  },
  {
    id: 'audiovisual',
    name: text('template.audiovisual'),
    avatar: { kind: 'color', value: 'green' },
    template: 'audiovisual',
    description: text('templateDescription.audiovisual'),
    addedBy: 'default',
    skills: [],
  },
]
// The crew of a project as it was kept: whoever it did not start with yet joins in their place, and the filming agent,
// which used to have the places and things too, no longer says so.
export function keptCrew(text: Text, kept: Agent[]): Agent[] {
  const first = startingCrew(text).map((d) => kept.find((a) => a.template === d.template) ?? d)
  const was = text('templateWas.filming')
  return [...first, ...kept.filter((a) => !first.includes(a))].map((a) =>
    a.template === 'filming' && a.description === was ? { ...a, description: text('templateDescription.filming') } : a,
  )
}

export const byTemplate = (ws: Pick<Workspace, 'agents'>, template: Agent['template']): Agent | undefined => ws.agents.find((a) => a.template === template)
export const defaultDirector = (ws: Pick<Workspace, 'agents'>): Agent => byTemplate(ws, 'director')!
// Said for the user by a button, with the chat it is said in opened.
export function sayToDirector(ws: Pick<Workspace, 'agents'>, dispatch: (action: WorkspaceAction) => void, text: string): void {
  const agentId = defaultDirector(ws).id
  dispatch({ type: 'send', agentId, text, attachments: [] })
  dispatch({ type: 'selectAgent', agentId, tab: 'chat' })
}

// Why an agent cannot be added or saved as it stands, as a message key; null when it can.
export function agentProblem(ws: Workspace, agent: NewAgent, editing: string | null): string | null {
  const others = ws.agents.filter((a) => a.id !== editing)
  if (agent.boundEntityId && others.some((a) => a.boundEntityId === agent.boundEntityId)) return 'agent.entityTaken'
  if (agent.template === 'filming' && others.filter((a) => a.template === 'filming').length >= FILMING_MAX) return 'agent.tooManyFilming'
  return null
}

// The agent named after @ in the text: the longest agent name that follows an @, so names with spaces match whole.
export function mentionedAgent(ws: Workspace, text: string, files: Attachment[] = []): Agent | undefined {
  const words = withoutFileNames(text, files)
  return [...ws.agents].sort((a, b) => b.name.length - a.name.length).find((a) => words.includes(`@${a.name}`))
}

// The text with the files named in it blanked out, every other character in its place: "@Lin.png" names a picture,
// not the actor Lin.
export const withoutFileNames = (text: string, files: Attachment[]): string =>
  files.reduce((words, f) => words.replaceAll(`@${f.name}`, (m) => ' '.repeat(m.length)), text)

// The crew first, then every actor: actors belong to the film, so they keep their place whichever scene is open.
export const railOf = (ws: Workspace): Agent[] => [...ws.agents.filter((a) => a.template !== 'actor'), ...ws.agents.filter((a) => a.template === 'actor')]

// Whether an actor plays this person of a scene. An actor is bound to its character by name, and the character's entity
// in the scene carries that name; the sample binds by entity id.
export const playsEntity = (agent: Agent, id: string, name: string): boolean =>
  agent.boundEntityId !== undefined && (agent.boundEntityId === id || agent.boundEntityId === name)

// The people and things of a scene as the user knows them: someone an actor plays has the actor's name, as in the list
// of agents.
export const shownNames = (ws: Workspace, entities: SceneFile['entities']): Record<string, string> =>
  Object.fromEntries(Object.entries(entities).map(([id, e]) => [id, ws.agents.find((a) => playsEntity(a, id, e.name))?.name ?? e.name]))

// Whether an actor's character is not in the open scene; false while the scene has no set to tell from.
export function isAway(ws: Workspace, agent: Agent): boolean {
  const entities = ws.scenes.find((s) => s.id === ws.ui.sceneId)?.files?.scene.entities
  return agent.boundEntityId !== undefined && entities !== undefined && !Object.entries(entities).some(([id, e]) => playsEntity(agent, id, e.name))
}
