import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { shotFrames, shotOf } from '../shared/shot-page.js'
import type { Tool } from './agent-tools.js'
import { submitTask, waitForTask } from './gateway.js'
import { tool, write, type Studio } from './studio.js'

// What a three-dimensional shot drawn by code is worked towards: its own picture of now, repainted by a model. An agent
// that only judges its light and surfaces by itself takes a grey stage for finished. The target is no picture of the film:
// it lies where no page can load it (shot-pages.ts) and nothing says where it comes from, so generate turns it down too.
export const TARGETS = '.forelens/targets'
const MODEL = 'seedream-v5.5-edit'
const ROUNDS = 2

export const paintTargetTool = (root: string, studio: Studio, agentId: string): Tool =>
  tool(
    'paint_target',
    'For a three-dimensional shot drawn by code whose light, surfaces or air look poor beside what the film wants: takes the picture the page draws now and has a model repaint it as you say, from the same camera and with everything at its place. You get both, to work the page towards the second. It is a target and nothing else: it is never part of the film, no page can load it and generate does not take it. Two for a shot at the most, and it is paid for, so first do what you can see for yourself. The drawn-by-code skill says how to work with it. Not for flat graphics, words or held drawings.',
    z.object({
      scene: z.string(),
      shot: z.string().describe('The shot id in the final cut'),
      page: z.string().describe('The .html file in the project folder that draws it'),
      second: z.number().nonnegative().describe('The second of the shot that shows best what is missing'),
      wanted: z
        .string()
        .min(1)
        .describe(
          "What is to be different, in the film's style and the scene's light: where the light comes from, how hard and how warm it is, what each surface is made of and how it takes the light, colours, haze. What stands where is not for these words",
        ),
      user_wants: z.string().min(1).optional().describe('Only for a third one: what the user said they want different in how the shot looks, in their words'),
    }),
    async ({ scene, shot, page, second, wanted, user_wants: asked }, signal) => {
      const b = studio.bundle(root, scene)
      if (!/\.html?$/i.test(page) || !existsSync(join(root, page))) throw new Error(`there is no page ${page} in the project folder`)
      const frames = shotFrames(b, shotOf(b, shot))
      const folder = `${TARGETS}/${scene}/${shot.replace(/[^\w-]/g, '_')}`
      const before = existsSync(join(root, folder)) ? readdirSync(join(root, folder)).filter((f) => f !== 'now.jpg').length : 0
      if (before >= ROUNDS && !asked)
        throw new Error(
          `this shot has had its ${ROUNDS} targets, in ${folder}. Where the same gap is still there, no further picture closes it: change how the page does it, another kind of light, material or shape, and not its figures once more.`,
        )
      const key = studio.gatewayKey()
      if (!key) return studio.text('gen.noKey')
      const frame = frames[Math.min(Math.round(second * b.fps), frames.length - 1)]!
      // Many a page gets ready while it draws its first frame.
      const { pictures } = await studio.photographPage(page, [frames[0]!, frame], { width: b.width, height: b.height })
      const now = write(root, `${folder}/now.jpg`, pictures.at(-1)!)
      const title = `${studio.text('made.code')} · ${shot}`
      const prompt = `Change only the light, the surfaces, the colours and the air in {{ref:images:1}}: ${wanted}\nThe camera stays, and every thing stays at its place, at its size and in its shape; nothing is added or taken away.`
      signal.throwIfAborted()
      const id = await submitTask(root, key, MODEL, { prompt, images: [now] }, studio.text)
      const { files } = await waitForTask(root, key, { id, title, agentId, model: MODEL }, studio.text, folder)
      return `The shot as it is: ${now}. The target: ${files.join(', ')}. Open both and say to yourself, one thing after another, what makes the difference: where the light comes from and how soft its shadows are, what is bright beside what is dark, how each surface takes the light, what the air does to what is far. Change the page for these, the largest first, and look at it again beside the target. What the model moved, added or wrote is no target.`
    },
  )
