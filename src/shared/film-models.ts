// The models a film is made with, each with its one job. No other is listed or taken: a model that cannot see the
// white model, the pictures or the voices makes everything settled before it worthless.
export const STORY_VIDEO = 'seedance-2.5-text-to-video'
export const WORDS_VIDEO = 'kling-v4.5-preview-text-to-video'
// Sees a clip and makes the sounds of what happens in it; of a longer one it does only the beginning, without a word.
export const SOUND_OF_PICTURE = 'hunyuan-video-foley'
export const SOUND_OF_PICTURE_SECONDS = 15
const FRAME_VIDEO = 'kling-v4.5-preview-image-to-video'

// What brings a sample of each video model to its full size. A sample is 480p and costs what any clip of that size
// costs; the full size keeps its words, files, length and seed, for 7 days.
export const FINAL_OF: Record<string, string> = {
  [STORY_VIDEO]: 'seedance-2.5-draft-final',
  [WORDS_VIDEO]: 'kling-v4.5-preview-draft-final',
  [FRAME_VIDEO]: 'kling-v4.5-preview-draft-final',
}
export const isFinal = (model: string): boolean => Object.values(FINAL_OF).includes(model)
export const SAMPLE_DAYS = 7

export const FILM_MODELS: Record<string, string> = {
  [STORY_VIDEO]:
    'every clip in which anyone or any place of the film is seen: the only one that is given the white-model video, the pictures and the voices together',
  [WORDS_VIDEO]: 'a clip without the white model, from words alone: nobody and no place of the film in it, or the user asked for it so',
  [FRAME_VIDEO]: 'a clip without the white model, from its first and last frame: only when the user asked for it so',
  'seedance-2.5-draft-final': "the full size of a Seedance clip, only when the user asked for it larger: `draft` is that clip's file",
  'kling-v4.5-preview-draft-final': "the full size of a Kling clip, only when the user asked for it larger: `draft` is that clip's file",
  'seedream-v5.5-text-to-image': 'the first picture of someone or something',
  'seedream-v5.5-edit': 'a picture made from pictures: a place over its stills, another view, a change',
  'qwen3-tts-voice-design': "a voice from words: a narrator's, who is never seen, or a character's while there is no picture of them yet",
  'seed-audio-1.5-stem-separation': 'taking the sound of a clip apart into voices, effects and music',
  [SOUND_OF_PICTURE]: `the sounds of what is seen in a finished clip, each at its moment: \`video\` is the clip, or the stretch of at most ${SOUND_OF_PICTURE_SECONDS} seconds, without the sound it has now: take_clip with \`silent\``,
  'sfx-1.6-text-to-audio': 'a sound of something that is not seen',
  'lyria-3-pro-music': 'music that runs on over several clips',
}

// Why this model is not used; null when it is one of the film's.
export const modelProblem = (model: string): string | null =>
  Object.hasOwn(FILM_MODELS, model)
    ? null
    : `ForeLens makes films with these models only, and ${model} is none of them:\n${Object.entries(FILM_MODELS)
        .map(([id, job]) => `- ${id}: ${job}`)
        .join('\n')}\nTake the one for this job. When the user named another, tell them so and what is used instead.`
