import { relative } from 'node:path'
import { z } from 'zod'
import { EDITORS, isDraftEditor, type Editor } from '../shared/edit-plan.js'
import { LANGUAGES } from '../shared/subtitles.js'
import type { Tool } from './agent-tools.js'
import { loadRecords } from './chat-log.js'
import { draftsFolder } from './edit-files/jianying.js'
import { filmFiles } from './film-library.js'
import { tool, type Studio } from './studio.js'

const NAMES: Record<Editor, string> = {
  jianying: '剪映',
  capcut: 'CapCut',
  premiere: 'Adobe Premiere Pro',
  resolve: 'DaVinci Resolve',
  finalcut: 'Final Cut Pro',
  otio: 'any program that reads OpenTimelineIO, such as Kdenlive',
}

const subtitleLanguages = z
  .enum(LANGUAGES)
  .optional()
  .describe('The language of the script, the second one, or both; left out, both where the subtitles have a second language')

// The film as a file, for an agent the user asks for it. Without this an agent joined the scenes with a command of its own,
// and their voices stayed as loud as each clip happened to come.
export const exportFilmTool = (root: string, studio: Studio): Tool =>
  tool(
    'export_film',
    'Exports the whole film, or one scene of it, as one video file into `exports`, as the export dialog does: the finished videos that stand in the scenes, one after the other, with their voices equally loud. Use it whenever the user wants the film as a file, and never join the scenes of the film with a command: their loudness would be left as each clip came. A scene without a finished video is shown by its previz. Each call makes a new file, and nothing in the film changes.',
    z.object({
      scene: z.string().optional().describe('A scene id; left out, the whole film'),
      subtitles: z.enum(['picture', 'file']).optional().describe('Drawn into the picture, or as an .srt file beside the video; left out, none'),
      languages: subtitleLanguages,
      previz: z
        .enum(['under', 'right', 'left'])
        .optional()
        .describe(
          'Shows the previz with the film, shot by shot: below it (beside it when the film is upright), or small in the top right or left corner; left out, the film alone',
        ),
    }),
    async ({ scene, subtitles, languages, previz }) => {
      const made = new TextDecoder().decode(
        await studio.window({
          ...{ kind: 'exportFilm', root, sceneId: scene ?? null },
          ...{ beside: previz ?? null, subtitles: subtitles ?? null, languages: languages ?? null },
        }),
      )
      const without = filmFiles(loadRecords(root)).filter((s) => !s.file && (!scene || s.id === scene))
      return `Exported to ${relative(root, made)}${subtitles === 'file' ? ', with the subtitles in an .srt file of the same name beside it' : ''}.${without.length > 0 ? ` No finished video yet, so shown by the previz, or left out when there is none: ${without.map((s) => s.title).join(', ')}.` : ''}`
    },
  )

// Takes the film to an editing program without the user having to go through the export dialog.
export const exportEditTool = (root: string, studio: Studio, home: string): Tool =>
  tool(
    'export_edit',
    'Exports the film, or one scene of it, as a project of an editing program, with every shot, sound, piece of music and subtitle as a clip of its own on a track, as the export dialog does. Each call makes a new one beside those before, and nothing in the film changes. Without `editor` it lists the programs there are. Read the fine-editing skill first.',
    z.object({
      editor: z.enum(EDITORS).optional().describe('The program the user chose'),
      scene: z.string().optional().describe('A scene id; left out, the whole film'),
      subtitles: subtitleLanguages,
    }),
    async ({ editor, scene, subtitles }) => {
      const here = (e: Editor): boolean => !isDraftEditor(e) || draftsFolder(e, home) !== null
      if (!editor)
        return EDITORS.map(
          (e) => `- ${e}: ${NAMES[e]}${isDraftEditor(e) ? (here(e) ? ', on this computer' : ', not on this computer: do not offer it') : ''}`,
        ).join('\n')
      if (!here(editor)) throw new Error(`${NAMES[editor]} is not on this computer, and its project can only be put among its own drafts.`)
      const made = new TextDecoder().decode(await studio.window({ kind: 'exportEdit', root, editor, sceneId: scene ?? null, languages: subtitles ?? null }))
      if (isDraftEditor(editor))
        return `There is a new draft in ${NAMES[editor]}, called "${made.split(/[\\/]/).at(-1)}". The drafts of the user's own are as they were. ${NAMES[editor]} reads its list only when it starts: when it is open already, the draft is not in it, so ask the user to close it and open it again, and do not close it for them.`
      return `Exported to ${relative(root, made)}, in a folder with every file it uses. To open it, give a program this path: ${made}${editor === 'finalcut' ? '' : '\nThe subtitles are the .srt file beside it and are imported there by themselves.'}${editor === 'otio' ? '\nThis format carries no loudness, so that is set again in the program.' : ''}`
    },
  )
