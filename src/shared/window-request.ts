import type { Span } from './loudness.js'
import type { Editor } from './edit-plan.js'
import type { Languages } from './subtitles.js'
import type { WearShelf } from './wear.js'

// Where the set is seen from, in metres.
export interface SetView {
  from: [number, number, number]
  at: [number, number, number]
}

// A sound or video file of the project laid under a video: from which second on, and how loud, 1 as it is. Music goes
// down while somebody speaks.
export interface LaidSound {
  file: string
  at: number
  volume: number
  music: boolean
  // Words spoken by somebody: a narrator, or a line recorded anew.
  voice?: boolean | undefined
}

// A clip of the project, or the part of it from one second to another.
export interface ClipPart {
  file: string
  from?: number | undefined
  to?: number | undefined
  // Its own sound is left out.
  silent?: boolean | undefined
}

// Work the main process asks the window for, since only a window draws the scene and encodes video; each is answered
// with the bytes of the file made.
export type WindowRequest =
  | { kind: 'recordVideo'; root: string; sceneId: string; camera: string | null; depth: boolean; from: number; to: number | null }
  // A JPEG of the set without its people, or with its `extras`, from high in one of the two corners that see the most of it, or from `view`.
  | { kind: 'photographSet'; root: string; sceneId: string; corner: 0 | 1; view?: SetView; extras?: true }
  // A JPEG of one frame of a scene, through one camera or the final cut's; with `over`, that picture of the project, or
  // the clip at second `at`, with the white model's outlines on it; `without` these people and things. `view`: seen from
  // there instead; `color`: in the colours of the preview, for people to look at.
  | {
      kind: 'photographShot'
      root: string
      sceneId: string
      camera: string | null
      frame: number
      over: string | null
      at: number | null
      without?: string[]
      view?: SetView & { fov?: number }
      color?: true
    }
  // Where the camera of a shot stands to film it as a shot of the library, with six pictures of it: JSON, not a picture.
  | { kind: 'placeCamera'; root: string; sceneId: string; shotId: string; library: string; who: string | null; other: string | null }
  // A JPEG of a clip at a second of it, or its last picture.
  | { kind: 'takeFrame'; root: string; file: string; at: number | null }
  // How much each picture of a clip differs from the two before it: JSON, not a picture.
  | { kind: 'measureFrames'; root: string; file: string }
  // A picture of the stretch with every part in red that never changes in it.
  | { kind: 'stillParts'; root: string; file: string; from: number; to: number }
  // The same of a part of a film, with how its camera moves from each twelfth of a second to the next, and the beat of its
  // sound: JSON, not a picture.
  | { kind: 'measureShots'; root: string; file: string; from: number; to: number }
  // One JPEG with the pictures of a video at these seconds, in rows of three.
  | { kind: 'framesOf'; root: string; file: string; at: number[] }
  // A JPEG of a costume or hairstyle of the library from all its sides.
  | { kind: 'wearPicture'; shelf: WearShelf; id: string }
  // `sounds` are heard with the clips, each from its second on; `ownSound`: whether the clips' own sound is kept;
  // `spoken`: the seconds in which somebody speaks.
  | { kind: 'joinVideos'; root: string; clips: ClipPart[]; ownSound: boolean; sounds: LaidSound[]; spoken: Span[] }
  // A WAV file of what is heard in a sound or video file from one second to another.
  | { kind: 'takeSound'; root: string; file: string; from: number; to: number | null }
  // One JPEG with these JPEG pictures side by side, in rows of three.
  | { kind: 'sheetOf'; root: string; pictures: Uint8Array[] }
  // One JPEG with the white model at these frames, each with its number, in rows of three.
  | { kind: 'whiteFrames'; root: string; sceneId: string; frames: number[] }
  // The people, things and models each shot of the final cut shows, by shot id: JSON, not a picture. `share`: only what
  // takes up at least this much of the picture at some moment.
  | { kind: 'seenInShots'; root: string; sceneId: string; share?: number }
  // The film, or one scene of it, saved as a project of an editing program: where it is, not a picture.
  | { kind: 'exportEdit'; root: string; editor: Editor; sceneId: string | null; languages: Languages | null }
  // The same as one video, as the user exports it: where it is, not a picture. `beside`: where its preview plays with it;
  // `subtitles`: drawn into the picture, or a file beside it.
  | {
      kind: 'exportFilm'
      root: string
      sceneId: string | null
      beside: 'under' | 'right' | 'left' | null
      subtitles: 'picture' | 'file' | null
      languages: Languages | null
    }
  // `pictures` are JPEG files, one a frame; `sound` is a sound or video file of the project heard with them.
  | { kind: 'encodePictures'; root: string; pictures: Uint8Array[]; fps: number; sound: string | null }
