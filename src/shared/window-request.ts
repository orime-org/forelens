// Work the main process asks the window for, since only a window draws the scene and encodes video; each is answered
// with the bytes of the file made.
export type WindowRequest =
  | { kind: 'recordVideo'; root: string; sceneId: string; camera: string | null; depth: boolean; from: number; to: number | null }
  | { kind: 'joinVideos'; root: string; clips: string[] }
  // `pictures` are JPEG files, one a frame; `sound` is a sound or video file of the project heard with them.
  | { kind: 'encodePictures'; root: string; pictures: Uint8Array[]; fps: number; sound: string | null }
