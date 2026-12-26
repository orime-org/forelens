// The picture shapes a film can have, all of them ones the video model makes, with the size its preview and recordings
// are drawn at.
export const PICTURE_SIZES = {
  '16:9': [1920, 1080],
  '9:16': [1080, 1920],
  '4:3': [1440, 1080],
  '3:4': [1080, 1440],
  '1:1': [1080, 1080],
  '21:9': [1920, 822],
} as const
export type Aspect = keyof typeof PICTURE_SIZES
export const ASPECTS = Object.keys(PICTURE_SIZES) as [Aspect, ...Aspect[]]

// The shape of a picture of this size, or its size when it is none of them.
export const aspectOf = ({ width, height }: { width: number; height: number }): string =>
  ASPECTS.find((a) => PICTURE_SIZES[a][0] === width && PICTURE_SIZES[a][1] === height) ?? `${width}×${height}`
