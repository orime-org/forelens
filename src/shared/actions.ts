import { z } from 'zod'

const frame = z.number().int().nonnegative()

export interface EntityPlacement {
  position: [number, number, number]
  yawDeg: number
}

export interface StartState {
  entities: Record<string, EntityPlacement>
  propStates: Record<string, string>
  attachments: Record<string, { characterId: string; hand: string }>
}

export const ActionInputSchema = z.discriminatedUnion('template', [
  z.object({ template: z.literal('sit'), characterId: z.string(), furnitureId: z.string(), seatPoint: z.string(), startFrame: frame, frames: frame.positive() }),
  z.object({ template: z.literal('attach'), characterId: z.string(), propId: z.string(), hand: z.string(), startFrame: frame }),
  z.object({ template: z.literal('open_letter'), characterId: z.string(), propId: z.string(), startFrame: frame, frames: frame.positive() }),
  z.object({ template: z.literal('turn'), characterId: z.string(), angleDeg: z.number(), startFrame: frame, frames: frame.positive() }),
  z.object({ template: z.literal('walk'), characterId: z.string(), path: z.array(z.tuple([z.number(), z.number()])).min(2), startFrame: frame, endFrame: frame }),
])

export type ActionInput = z.infer<typeof ActionInputSchema>
export type Action = ActionInput & { id: string }

export const PropStateInputSchema = z.object({ propId: z.string(), frame, state: z.string() })
export type PropStateInput = z.infer<typeof PropStateInputSchema>

export interface SceneData {
  id: string
  lengthFrames: number
  startState: StartState
  characters: string[]
  props: Record<string, { states: string[] }>
  furniture: Record<string, { attachPoints: string[] }>
  actions: Action[]
  propStateTracks: Record<string, { frame: number; state: string }[]>
}


function endFrameOf(a: ActionInput): number {
  if (a.template === 'walk') return a.endFrame
  if (a.template === 'attach') return a.startFrame
  return a.startFrame + a.frames
}

export function createAction(scene: SceneData, input: ActionInput): SceneData {
  const a = ActionInputSchema.parse(input)
  if (!scene.characters.includes(a.characterId)) throw new Error(`character ${a.characterId} is not in this scene`)
  if (a.template === 'sit') {
    const f = scene.furniture[a.furnitureId]
    if (!f) throw new Error(`furniture ${a.furnitureId} is not in this scene`)
    if (!f.attachPoints.includes(a.seatPoint)) throw new Error(`${a.furnitureId} has no attach point ${a.seatPoint}`)
  }
  if ((a.template === 'attach' || a.template === 'open_letter') && !scene.props[a.propId]) {
    throw new Error(`prop ${a.propId} is not in this scene`)
  }
  if (a.template === 'walk' && a.endFrame <= a.startFrame) throw new Error('a walk must end after it starts')
  const end = endFrameOf(a)
  if (end > scene.lengthFrames) throw new Error(`the action ends at frame ${end}, past the scene end (${scene.lengthFrames})`)
  return { ...scene, actions: [...scene.actions, { ...a, id: `action-${scene.actions.length + 1}` }] }
}

export function setPropState(scene: SceneData, input: PropStateInput): SceneData {
  const p = PropStateInputSchema.parse(input)
  const prop = scene.props[p.propId]
  if (!prop) throw new Error(`prop ${p.propId} is not in this scene`)
  if (!prop.states.includes(p.state)) throw new Error(`${p.propId} has no state ${p.state}; its states are ${prop.states.join(', ')}`)
  if (p.frame >= scene.lengthFrames) throw new Error(`frame ${p.frame} is past the scene end (${scene.lengthFrames})`)
  const track = (scene.propStateTracks[p.propId] ?? []).filter((c) => c.frame !== p.frame)
  track.push({ frame: p.frame, state: p.state })
  track.sort((x, y) => x.frame - y.frame)
  return { ...scene, propStateTracks: { ...scene.propStateTracks, [p.propId]: track } }
}
