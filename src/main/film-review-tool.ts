import { existsSync, statSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { z } from 'zod'
import { resolveSegments } from '../shared/edit-version.js'
import { mediaOf } from '../shared/made-files.js'
import type { Tool } from './agent-tools.js'
import { loadRecords } from './chat-log.js'
import { clipSheets, heardIn } from './clip-input.js'
import { filmFiles, outOfDate } from './film-library.js'
import { filmScenes, reviewFilm, type FilmScene } from './whole-film.js'
import { cutsIn } from './frames-measured.js'
import { fullSizeUntil } from './full-size.js'
import { fileSeconds } from './gateway.js'
import type { Judge } from './judging.js'
import type { AsActor } from './look-at-made.js'
import { ownersOnFilm } from './owners-look.js'
import { planIn } from './plan.js'
import { comparedFile, tool, type Keep, type Studio } from './studio.js'

const evenly = (last: number, count: number): number[] => [
  ...new Set(Array.from({ length: count }, (_, n) => Math.round(((last * n) / (count - 1)) * 100) / 100)),
]

// The film judged as a whole: as it stands in the scenes, or as it came out of an editing program.
export function reviewFilmTool(root: string, studio: Studio, agentId: string, judge: Judge, keep: Keep, asActor?: AsActor): Tool {
  const editedScene = async (file: string, script: string): Promise<FilmScene> => {
    const key = studio.gatewayKey()
    const seconds = fileSeconds(root, file)
    return {
      title: basename(file),
      file,
      seconds,
      script,
      // A picture every three seconds, and as many as can still be looked at.
      pictures: await clipSheets(
        root,
        studio,
        keep,
        'renders/looked/film-edited',
        file,
        evenly(Math.max(0, seconds - 0.1), Math.min(90, Math.max(9, Math.ceil(seconds / 3)))),
      ),
      beside: await cutsIn(root, studio, keep, 'renders/looked/film-edited', file, null),
      heard: key ? await heardIn(root, studio, file, { key, agentId }) : null,
    }
  }
  return tool(
    'review_film',
    'Has somebody who took no part in it judge the finished film as a whole, as its first viewer: the joins from scene to scene, whether people, voices, places and style stay the same, sound, music, pace, words on the screen, and whether the story is understood. At the same time every actor looks at the one they play from the first scene to the last, and the audiovisual agent at every place, thing and sound. It judges the finished video that stands in each scene, as the user plays and exports them, and is called once they are all there and each is right by itself; what you mended elsewhere, sound too, is put into its scene with place_real_video first. It takes a few minutes and judges again when a scene has a new video. With `edited` it judges the film as it came out of an editing program, held against the one before it.',
    z.object({
      meant: z
        .array(z.string().min(1))
        .default([])
        .describe('What is meant to be so, each with the reason, such as a character who looks different after ten years, or a scene cut out in the editing'),
      edited: z
        .string()
        .optional()
        .describe(
          'The video exported from the editing program, as a path in the project folder, such as outside/film.mp4. Left out for the film as it stands in ForeLens',
        ),
    }),
    async ({ meant, edited }, signal) => {
      if (edited && (mediaOf(edited) !== 'video' || relative(root, resolve(root, edited)).startsWith('..') || !existsSync(join(root, edited))))
        throw new Error(`There is no video ${edited} in the project folder.`)
      const scenes = filmFiles(loadRecords(root))
      const without = scenes.filter((s) => !s.file)
      const old = outOfDate(
        root,
        scenes.flatMap((s) => s.file ?? []),
      )
      if (old) throw new Error(old)
      if (scenes.length === 0 || without.length > 0)
        throw new Error(`There is no finished video yet of: ${without.map((s) => s.title).join(', ') || 'any scene'}.`)
      const plan = planIn(loadRecords(root))
      const key = studio.gatewayKey()
      const film: FilmScene[] = []
      for (const [i, s] of scenes.entries()) {
        const file = s.file!
        const seconds = fileSeconds(root, file)
        const last = Math.max(0, seconds - 0.1)
        const moments = evenly(last, 9)
        // The start of every shot, whatever the clip was made from and whenever: one made before its scene was built, or
        // brought by the user, was never held against it.
        const b = studio.bundle(root, s.id)
        const beside: string[] = []
        const shots = Object.keys(b.scene.entities).length > 0 ? resolveSegments(b.cut, b.scene.lengthFrames) : []
        for (const shot of shots) {
          const at = Math.round((shot.startFrame / b.fps) * 100) / 100
          if (at < last)
            beside.push(
              `${keep(comparedFile(file, at), await studio.window({ kind: 'photographShot', root, sceneId: s.id, camera: null, frame: shot.startFrame, over: file, at }))} (${at} s)`,
            )
        }
        const planned = shots.length > 0 ? shots.slice(1).map((x) => x.startFrame / b.fps) : null
        beside.push(...(await cutsIn(root, studio, keep, `renders/looked/film-${i + 1}`, file, planned)))
        film.push({
          beside,
          title: s.title,
          file,
          seconds,
          pictures: await clipSheets(root, studio, keep, `renders/looked/film-${i + 1}`, file, moments),
          heard: key ? await heardIn(root, studio, file, { key, agentId }) : null,
          script: plan.scenes[i]?.script ?? '',
        })
      }
      const after = edited && (await editedScene(edited, film.map((s) => s.script).join('\n\n')))
      const judged = after ? [after] : film
      const against = after ? { title: after.title, mark: `${after.file}@${statSync(join(root, after.file)).mtimeMs}`, before: filmScenes(film) } : undefined
      const [found, theirs] = await Promise.all([
        reviewFilm(root, plan, judged, judge, meant, signal, against),
        asActor ? ownersOnFilm(root, studio, plan, judged, meant, asActor, signal, against) : { open: '', left: '', said: [] },
      ])
      const { seen } = found
      const open = [found.open, theirs.open].filter(Boolean).join('\n')
      const left = [found.left, theirs.left].filter(Boolean).join('\n')
      const blind = seen && `\nThe film as somebody told it who watched it and knew nothing about it; give it to the user in their words:\n${seen}`
      if (after)
        return open
          ? `The edited film is not right yet:\n${open}${blind}\nMend it in the program it was edited in, or in ForeLens when it comes from there, export it again and call review_film again.`
          : `The edited film holds together.${left ? ` Small things, for the user to know:\n${left}` : ''}${blind && `${blind}\n`} Put it to the user as an awaiting_user row of the task table with the video in its files: they look at it and agree, or say what to change.`
      if (!open)
        return `The film holds together.${left ? ` Small things, for the user to know:\n${left}` : ''}${blind && `${blind}\n`} Put it to the user as an awaiting_user row of the task table that shows the film: they play it whole from its card, pin notes on it and agree, or say what to change. ${fullSizeUntil(
          root,
          film.map((s) => s.file),
        )}`
      return `The film does not hold together yet:\n${open}${blind}\nHave each mended where it comes from by the agent whose work it is, and call review_film again.`
    },
  )
}
