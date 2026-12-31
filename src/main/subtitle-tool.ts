import { z } from 'zod'
import { broken, spokenLines, SubtitleLineSchema, type SubtitleLine } from '../shared/subtitles.js'
import { fileAddress } from '../shared/workspace/pictures.js'
import type { Tool } from './agent-tools.js'
import { loadRecords } from './chat-log.js'
import { filmFiles } from './film-library.js'
import { tool, type Studio } from './studio.js'

const KeptSchema = z.object({ scenes: z.array(z.object({ id: z.string(), subtitles: z.array(SubtitleLineSchema).optional() })) }).catch({ scenes: [] })

const WordsSchema = z.object({
  scene: z.string().describe('The scene id'),
  line: z.string().describe('The id of the line, as listed'),
  parts: SubtitleLineSchema.shape.parts.describe(
    'What stands in the picture one after the other while the line is said; all of them, also those that stay as they are',
  ),
  times: z
    .array(z.object({ from: z.number().nonnegative(), to: z.number().nonnegative() }))
    .optional()
    .describe('One for every part, in seconds of the finished video of the scene; only when the user wants it to stand elsewhere than where the voice is'),
})

// The subtitles of the film: what the script says is there by itself, in time with the voices; this breaks it otherwise
// or writes a second language.
export function subtitleTool(root: string, studio: Studio): Tool {
  const linesIn = (scene: string): ReturnType<typeof spokenLines> => spokenLines(studio.bundle(root, scene).sounds)
  return tool(
    'subtitles',
    'The subtitles of the film. ForeLens makes them by itself: the words are those of the lines in the scene file, the times are taken from the voices in each finished video, and taken anew after a retake; the user sees them over the picture and on the timeline, and chooses at the export whether they stand in the picture or in an SRT file. Without `lines` it lists every line with its id and how it is broken. With `lines` it writes how a line is broken and its second language: one or two short lines at a time, broken where the sentence breathes, a translation that is said as easily as the line itself and is as short. What you do not name stays.',
    z.object({ lines: z.array(WordsSchema).min(1).optional() }),
    ({ lines }) => {
      const records = loadRecords(root)
      const films = filmFiles(records)
      if (lines) {
        const written = lines.map(({ scene, line, parts, times }): [string, SubtitleLine] => {
          const spoken = linesIn(scene).find((s) => s.id === line)
          if (!spoken)
            throw new Error(
              `Nothing was written: scene ${scene} has no line ${line}. Its lines: ${
                linesIn(scene)
                  .map((s) => s.id)
                  .join(', ') || 'none'
              }.`,
            )
          const film = films.find((f) => f.id === scene)?.file
          if (times && !film) throw new Error(`Nothing was written: scene ${scene} has no finished video to give times in.`)
          if (times && (times.length !== parts.length || times.some((s) => s.to <= s.from)))
            throw new Error(`Nothing was written: ${line} of ${scene} needs one time for each of its ${parts.length} parts, each ending after it begins.`)
          return [scene, { line, of: spoken.text, parts, ...(times ? { times: { film: fileAddress(film!), spans: times } } : {}) }]
        })
        for (const scene of new Set(written.map(([s]) => s)))
          studio.writeSubtitles(
            root,
            scene,
            written.filter(([s]) => s === scene).map(([, l]) => l),
          )
        return `Written: ${written.length}. The user sees them on the timeline, in the row of subtitles.`
      }
      const { scenes } = KeptSchema.parse(records)
      const listed = films.flatMap(({ id, title }) => {
        const own = scenes.find((s) => s.id === id)?.subtitles
        // A scene that is not built yet has no lines.
        const said = ((): ReturnType<typeof spokenLines> => {
          try {
            return linesIn(id)
          } catch {
            return []
          }
        })()
        return said.map((s) => {
          const parts = own?.find((k) => k.line === s.id && k.of === s.text)?.parts ?? broken(s.text).map((text) => ({ text }))
          return `${id} (${title}) ${s.id}, ${s.speaker ?? 'narrator'}: ${JSON.stringify(parts)}`
        })
      })
      return listed.length > 0 ? listed.join('\n') : 'Nobody speaks in the film yet.'
    },
  )
}
