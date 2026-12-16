import { applyOperation, type Entity, type Operation, type SceneData, type Vec3 } from '../operations.js'
import type { WrittenEditVersion } from '../edit-version.js'
import type { SceneIntent } from '../operations.js'
import type { Waiver } from '../physics.js'
import type { RoomBounds } from '../room.js'
import { resolveBundle, type SceneBundle } from '../scene-file.js'
import type { WrittenSound } from '../sound.js'
import type { Shape, Shapes } from '../prefab.js'
import { encodeWav, pulseClip } from '../sound.js'
import { REAL_WORLD } from '../world.js'

// audioFiles holds the WAV bytes for each sound file, written into the project's audio/ folder when seeding.
export type Sample = SceneBundle & { audioFiles: Record<string, Uint8Array> }

// A sample written as a scene file would hold it, with its frames worked out.
export function sampleOf(parts: Pick<SceneBundle, 'fps' | 'width' | 'height' | 'cameras' | 'shapes' | 'names' | 'world'> & { scene: SceneIntent; cut: WrittenEditVersion; sounds: WrittenSound[]; waivers?: Waiver[]; room?: RoomBounds; audioFiles: Record<string, Uint8Array> }): Sample {
  const { scene, cut, sounds, waivers = [], audioFiles, fps, width, height, cameras, shapes, names, world, room } = parts
  return { ...resolveBundle({ fps, width, height, cameras, shapes, names, world, ...(room ? { room } : {}), written: { scene, cut, sounds, waivers } }), audioFiles }
}

const SAMPLE_RATE = 48000

// The sample clips: a room tone under the whole scene and the line both carry a marker every second, so a clip that
// starts at frame 0 and one that starts later are both checked when playback joins them part-way.
const CLIPS: Record<string, { seconds: number; toneHz: number; markerEverySeconds?: number }> = {
  'room-tone.wav': { seconds: 10, toneHz: 110, markerEverySeconds: 1 },
  'letter-rustle.wav': { seconds: 0.5, toneHz: 880 },
  'lin-line.wav': { seconds: 2, toneHz: 220, markerEverySeconds: 1 },
}

// A person faces +Z, so their right is -X.
const HANDS = { hand_l: { position: [0.25, 0.9, 0.2], rotationDeg: [0, 0, 0] }, hand_r: { position: [-0.25, 0.9, 0.2], rotationDeg: [0, 0, 0] } } satisfies Shape['attachPoints']
// People stroll at about 0.5 m/s and walk briskly at about 2.1 m/s.
const WALK = { walk: [0.5, 2.1] } satisfies Shape['clipSpeeds']

// Everyone and everything in the sample film. The scenes share the room and take the cast they need.
export const FILM_ENTITIES: Record<string, Entity> = {
  lin: { kind: 'character', clips: ['walk', 'sit', 'read', 'stand'], attachPoints: ['hand_l', 'hand_r'], states: [] },
  mei: { kind: 'character', clips: ['walk', 'stand'], attachPoints: ['hand_l', 'hand_r'], states: [] },
  tao: { kind: 'character', clips: ['walk', 'stand'], attachPoints: ['hand_l', 'hand_r'], states: [] },
  letter: { kind: 'prop', clips: [], attachPoints: [], states: ['folded', 'open'] },
  chair: { kind: 'prop', clips: [], attachPoints: ['seat'], states: [] },
  table: { kind: 'prop', clips: [], attachPoints: ['top'], states: [] },
  lamp: { kind: 'prop', clips: [], attachPoints: [], states: [] },
  door: { kind: 'prop', clips: [], attachPoints: ['hinge'], states: [] },
}
export const FILM_NAMES: Record<string, string> = { lin: 'Lin', mei: 'Mei', tao: 'Tao', letter: 'Letter', chair: 'Chair', table: 'Table', lamp: 'Lamp', door: 'Door' }
export const FILM_SHAPES: Shapes = {
  // Seated clips lower Lin's pillar to seated head height.
  lin: { size: [0.45, 1.65, 0.3], attachPoints: { ...HANDS, hand_r: { position: [-0.25, 0.9, 0.2], rotationDeg: [-90, 0, 0] } }, clipHeights: { sit: 1.2, read: 1.2 }, clipSpeeds: WALK },
  mei: { size: [0.42, 1.6, 0.28], attachPoints: HANDS, clipSpeeds: WALK },
  tao: { size: [0.5, 1.8, 0.32], attachPoints: HANDS, clipSpeeds: WALK },
  letter: { size: [0.21, 0.01, 0.15], attachPoints: {}, stateSizes: { folded: [0.105, 0.01, 0.15], open: [0.21, 0.002, 0.15] } },
  chair: { size: [0.5, 0.45, 0.5], attachPoints: { seat: { position: [0, 0.45, 0], rotationDeg: [0, 0, 0] } } },
  table: { size: [1.2, 0.75, 0.7], attachPoints: { top: { position: [0, 0.75, 0], rotationDeg: [0, 0, 0] } } },
  lamp: { size: [0.2, 0.45, 0.2], attachPoints: {} },
  door: { size: [0.9, 2.1, 0.05], attachPoints: { hinge: { position: [-0.45, 0, 0], rotationDeg: [0, 0, 0] } }, fixed: true },
}

// The sample without someone who is not in the scene.
export function castOf<T>(all: Record<string, T>, absent: string[]): Record<string, T> {
  return Object.fromEntries(Object.entries(all).filter(([id]) => !absent.includes(id)))
}

// Someone pushes the door in the back wall open: it swings 90 degrees into the room about its hinge at the left edge
// of the doorway, with a key every other frame on the arc, so the straight lines between keys keep the hinge in the frame.
export const DOOR_SWING_FRAMES = 24
export function pushDoorOpen(by: string, limb: 'hand_l' | 'hand_r', from: number): Operation[] {
  const keys = Array.from({ length: DOOR_SWING_FRAMES / 2 + 1 }, (_, i) => {
    const turn = (i * 2) / DOOR_SWING_FRAMES
    const angle = (turn * Math.PI) / 2
    const round = (v: number): number => Math.round(v * 10000) / 10000 || 0
    return { frame: from + i * 2, position: [round(-1.95 + 0.45 * Math.cos(angle)), 0, round(-1.2 + 0.45 * Math.sin(angle))] as Vec3, yawDeg: round(-90 * turn) }
  })
  return [
    { op: 'reach', entityId: by, limb, target: { entityId: 'door' }, startFrame: from, frames: DOOR_SWING_FRAMES },
    { op: 'move', entityId: 'door', keys },
  ]
}

// The letter-reading scene: Lin walks to the chair at the table, sits, picks up the letter and unfolds it; Mei comes up
// to the door in the back wall, pushes it open and walks in.
export function readingSample(): Sample {
  const base: SceneData = {
    id: 'reading',
    lengthFrames: 240,
    entities: castOf(FILM_ENTITIES, ['tao']),
    startState: {
      transforms: {
        lin: { position: [-1.5, 0, 1.5], yawDeg: 90 },
        mei: { position: [-1.5, 0, -2.6], yawDeg: 0 },
        letter: { position: [1, 0.75, 0.1], yawDeg: 0 },
        chair: { position: [1, 0, 0.75], yawDeg: 180 },
        table: { position: [1, 0, 0], yawDeg: 0 },
        lamp: { position: [1.45, 0.75, -0.15], yawDeg: 0 },
        door: { position: [-1.5, 0, -1.2], yawDeg: 0 },
      },
      propStates: { letter: 'folded' },
      attachments: {},
    },
    tracks: {},
  }
  const onChair = { entityId: 'chair', point: 'seat' }
  const operations: Operation[] = [
    // She stops beside the chair and slides onto it as she sits.
    { op: 'move', entityId: 'lin', keys: [{ frame: 0, position: [-1.5, 0, 1.5], yawDeg: 90 }, { frame: 48, position: [0.55, 0, 0.75], yawDeg: 110 }, { frame: 72, position: [1, 0, 0.75], yawDeg: 180 }] },
    { op: 'play_clip', entityId: 'lin', clip: 'walk', startFrame: 0, frames: 48, loop: true },
    { op: 'play_clip', entityId: 'lin', clip: 'sit', startFrame: 48, frames: 24, on: onChair },
    { op: 'reach', entityId: 'lin', limb: 'hand_r', target: { entityId: 'letter' }, startFrame: 72, frames: 12 },
    { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 84 },
    // At 3.5 s she turns 15 degrees to the left in her seat.
    { op: 'move', entityId: 'lin', keys: [{ frame: 84, position: [1, 0, 0.75], yawDeg: 180 }, { frame: 96, position: [1, 0, 0.75], yawDeg: 195 }] },
    { op: 'change_state', entityId: 'letter', state: 'open', startFrame: 88, endFrame: 118, actor: 'lin', hands: ['hand_l', 'hand_r'] },
    { op: 'play_clip', entityId: 'lin', clip: 'read', startFrame: 120, frames: 120, on: onChair },
    { op: 'move', entityId: 'mei', keys: [{ frame: 12, position: [-1.5, 0, -2.6], yawDeg: 0 }, { frame: 36, position: [-1.5, 0, -1.8], yawDeg: 0 }] },
    { op: 'play_clip', entityId: 'mei', clip: 'walk', startFrame: 12, frames: 24, loop: true },
    { op: 'play_clip', entityId: 'mei', clip: 'stand', startFrame: 36, frames: 24 },
    ...pushDoorOpen('mei', 'hand_r', 36),
    { op: 'move', entityId: 'mei', keys: [{ frame: 60, position: [-1.5, 0, -1.8], yawDeg: 0 }, { frame: 78, position: [-1.5, 0, -0.9], yawDeg: 30 }, { frame: 114, position: [0.2, 0, -0.6], yawDeg: 60 }, { frame: 126, position: [0.2, 0, -0.6], yawDeg: 30 }] },
    { op: 'play_clip', entityId: 'mei', clip: 'walk', startFrame: 60, frames: 54, loop: true },
    { op: 'play_clip', entityId: 'mei', clip: 'stand', startFrame: 114, frames: 126 },
  ]
  return sampleOf({
    fps: 24,
    width: 1920,
    height: 1080,
    scene: operations.reduce(applyOperation, base),
    cameras: [
      { id: 'cam-a', position: [-2.5, 1.7, 4], target: [0.5, 0.9, 0.5], focalLength: 24, sensor: 'super35' },
      { id: 'cam-b', position: [1, 1.25, -1.3], target: [1, 1.05, 0.75], focalLength: 50, sensor: 'super35' },
      // Over her right shoulder, onto the letter in her hands.
      { id: 'cam-c', position: [1.72, 1.55, 1.25], target: [1.28, 0.95, 0.5], focalLength: 35, sensor: 'super35' },
      { id: 'cam-d', position: [-0.3, 1.6, 2.6], target: [-1.2, 1, -1.2], focalLength: 28, sensor: 'super35' },
      { id: 'cam-e', position: [1, 4, 0.4], target: [1, 0.75, 0.3], focalLength: 35, sensor: 'super35' },
      { id: 'cam-f', position: [1.6, 1.5, 1.8], target: [0.2, 1.4, -0.6], focalLength: 50, sensor: 'super35' },
    ],
    cut: {
      id: 'cut-1',
      shots: [
        { shotId: 's1', startFrame: 0, cameraId: 'cam-a' },
        { shotId: 's2', startFrame: 36, cameraId: 'cam-d' },
        { shotId: 's3', startFrame: 84, cameraId: 'cam-c' },
        { shotId: 's4', startFrame: 120, cameraId: 'cam-b' },
        { shotId: 's5', startFrame: 180, cameraId: 'cam-f' },
      ],
    },
    sounds: [
      { id: 'room-tone', track: 'music', file: 'room-tone.wav', startFrame: 0 },
      { id: 'letter-rustle', track: 'sfx', file: 'letter-rustle.wav', startFrame: 84 },
      // Off the room tone's whole-second markers, so the line's own pulse is heard apart from them.
      { id: 'lin-line', track: 'dialogue', file: 'lin-line.wav', startFrame: 130 },
    ],
    audioFiles: Object.fromEntries(Object.entries(CLIPS).map(([file, c]) => [file, encodeWav(pulseClip(SAMPLE_RATE, c.seconds, c.toneHz, c.markerEverySeconds), SAMPLE_RATE)])),
    world: REAL_WORLD,
    waivers: [],
    // The back wall stands where the door is; the doorway is the door's width and height.
    room: { min: [-3.5, 0, -1.2], max: [5, 2.8, 4], openings: [{ wall: 'minZ', from: -1.95, to: -1.05, height: 2.1 }] },
    names: castOf(FILM_NAMES, ['tao']),
    shapes: castOf(FILM_SHAPES, ['tao']),
  })
}

// Every frame where a pulse reaches the mix: each clip's first frame, and the markers of the clips that carry one
// every second, which show whether a clip already under way plays from the right place.
export function readingPulseFrames(): number[] {
  const { sounds, fps } = readingSample()
  return sounds
    .flatMap((s) => {
      const { seconds, markerEverySeconds } = CLIPS[s.file]!
      const count = markerEverySeconds ? Math.ceil(seconds / markerEverySeconds) : 1
      return Array.from({ length: count }, (_, k) => s.startFrame + k * (markerEverySeconds ?? 0) * fps)
    })
    .sort((a, b) => a - b)
}

