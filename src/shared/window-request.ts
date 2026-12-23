// Where the set is seen from, in metres.
export interface SetView {
  from: [number, number, number]
  at: [number, number, number]
}

// Work the main process asks the window for, since only a window draws the scene and encodes video; each is answered
// with the bytes of the file made.
export type WindowRequest =
  | { kind: 'recordVideo'; root: string; sceneId: string; camera: string | null; depth: boolean; from: number; to: number | null }
  // A JPEG of the set without its people, from high in one of the two corners that see the most of it, or from `view`.
  | { kind: 'photographSet'; root: string; sceneId: string; corner: 0 | 1; view?: SetView }
  | { kind: 'joinVideos'; root: string; clips: string[] }
  // `pictures` are JPEG files, one a frame; `sound` is a sound or video file of the project heard with them.
  | { kind: 'encodePictures'; root: string; pictures: Uint8Array[]; fps: number; sound: string | null }
