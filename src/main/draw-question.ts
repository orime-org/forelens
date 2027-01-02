import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { Answer, AskUser } from '../shared/ask-user.js'
import type { SetView } from '../shared/window-request.js'
import type { Decision, Fault } from './judging.js'
import { tool, write, type Studio } from './studio.js'
import type { Tool } from './agent-tools.js'

// What is seen is hard to put into words and harder to decide on from them. So before the user is asked about faults that
// nobody could settle, somebody draws each of them: as it is now, and as it would be mended. The user picks a picture.
export const DRAWS = `You draw for a film maker what they have to decide. Something was made for their film, somebody else found faults in it, and after three rounds they are still there; now the film maker decides. They have read neither the prompt nor the reviews and know none of the words the reviewers use. What is seen cannot be told to them in words, so you show it, now and quickly, since they wait for you: for each fault one picture of how it is now and one of how it would be mended, alike in everything but that fault.

How to make the pictures, in this order:
- What is there already is the best picture of how it is now: a picture or a frame of a finished clip, by its path. Never a frame of a white-model video, where people are pillars nobody can read; take a still of that moment instead.
- \`still\` photographs the white model of a scene at any frame, through its own camera or from any place you say: another distance, height, side or lens is shown by a still from there. People have a body in it. Two or three for a fault are enough.
- \`draw\` turns HTML and SVG into a picture: put stills and pictures of the project in it, cut to the part that matters, and draw over them what a still cannot show: an arrow where the light comes from or somebody walks, a frame round what is meant, a figure where somebody would stand. Few and large marks, and at most a word or two on it, in the film maker's language. When nothing of the place exists yet, a simple drawing does.
Open every picture you made and look: would somebody who sees the two for one second say what is different? If not, make it plainer.

Then call \`show\` once with all of it. One point for each fault; faults that one change would settle go together as one, and there are four points at most. The words of a fault often hold several things: ask only about the one that makes it heavy and that the film maker would see at once, and leave everything smaller to whoever mends it. Write in the language the film is written in, as you would talk to a friend beside you: what is asked in one short sentence about what is seen in the film, and under each picture a few words on what is different in it. No word of the trade that a viewer would not use, no names of files, no numbers of shots without what happens in them, nothing about prompts, plans, white models or rounds. When a fault cannot be seen at all, such as a line or a sound, leave its pictures out and say it in those few words. When you are through, end with one sentence.`

const Side = z.object({
  what: z.string().trim().min(1).max(40).describe('What is different in this picture, in a few words'),
  picture: z.string().optional().describe('Its path in the project folder, .jpg, .png or .webp; left out only when nothing of it can be seen'),
})
const ShowSchema = z.object({
  points: z
    .array(
      z.object({
        faults: z.array(z.number().int().positive()).min(1).describe('The numbers of the faults it is about'),
        question: z.string().trim().min(1).max(50),
        now: Side,
        mended: Side,
      }),
    )
    .min(1)
    .max(4),
})
export type Point = z.infer<typeof ShowSchema>['points'][number]

const Place = z.tuple([z.number(), z.number(), z.number()])

// The tools of whoever draws; `shown` is told what they show in the end.
export const drawingTools = (root: string, studio: Studio, count: number, isPicture: (path: string) => boolean, shown: (points: Point[]) => void): Tool[] => {
  const name = (): string => `.forelens/asked/${randomUUID().slice(0, 8)}`
  return [
    tool(
      'still',
      'One still of the white model of a scene, in colour.',
      z.object({
        scene: z.string().describe('The id of the scene'),
        frame: z.number().int().nonnegative(),
        view: z
          .object({ from: Place, at: Place, fov: z.number().min(5).max(120).optional().describe('The angle the lens sees from top to bottom, in degrees') })
          .optional()
          .describe('Where to stand and look, in metres as in the scene file; left out, the camera on air at that frame'),
      }),
      async ({ scene, frame, view }) => {
        const b = studio.bundle(root, scene)
        if (frame >= b.scene.lengthFrames) throw new Error(`this scene has ${b.scene.lengthFrames} frames`)
        const bytes = await studio.window({
          kind: 'photographShot',
          root,
          sceneId: scene,
          camera: null,
          frame,
          over: null,
          at: null,
          color: true,
          ...(view ? { view: view as SetView & { fov?: number } } : {}),
        })
        return `Took ${write(root, `${name()}.jpg`, bytes)}.`
      },
    ),
    tool(
      'draw',
      'A picture from HTML and SVG, 900 pixels wide. Pictures of the project are named from its root, such as /renders/still.jpg; nothing is loaded from the network.',
      z.object({
        html: z
          .string()
          .min(1)
          .describe('What stands in the picture; a box 900 pixels wide and as high as you say is round it, and `position: absolute` counts from its corner'),
        height: z.number().int().min(200).max(1600).default(506),
      }),
      async ({ html, height }) => {
        const page = write(
          root,
          `${name()}.html`,
          Buffer.from(
            `<!doctype html><meta charset="utf-8"><style>html,body{margin:0!important;padding:0!important;max-width:none!important}</style><div style="position:relative;overflow:hidden;width:900px;height:${height}px">${html}</div>`,
          ),
        )
        const { picture, problems } = await studio.photographWhole(page, height)
        return `Took ${write(root, page.replace(/html$/, 'jpg'), picture)}.${problems.length > 0 ? `\nThe page logged:\n${problems.join('\n')}` : ''}`
      },
    ),
    tool('show', 'What the film maker is shown: all points at once.', ShowSchema, ({ points }) => {
      const told = new Set(points.flatMap((p) => p.faults))
      const missing = Array.from({ length: count }, (_, i) => i + 1).filter((n) => !told.has(n))
      if (missing.length > 0) throw new Error(`nothing is shown for ${missing.join(', ')}`)
      for (const { now, mended } of points) {
        if (!now.picture !== !mended.picture) throw new Error('a point has either both pictures or none')
        for (const p of [now.picture, mended.picture]) if (p && !isPicture(p)) throw new Error(`there is no picture ${p} in the project folder`)
        if (now.picture && now.picture === mended.picture) throw new Error('both pictures of a point are the same')
      }
      shown(points)
      return 'Shown. End now.'
    }),
  ]
}

export const drawingMessage = (title: string, left: Fault[], about: string): string =>
  [
    `What it is: ${title}.`,
    '',
    'The faults that are left:',
    ...left.map((f, i) => `${i + 1}) ${[f.noticed, f.mend ?? f.found].filter(Boolean).join(' ')}`),
    ...(about ? ['', 'What the reviewer was given, for you to know the film and to find its files:', about] : []),
  ].join('\n')

// The card made of what was drawn, and what the answers to it come to.
// `said`: what the director did about it and advises, over the first point.
export function pointsCard(points: Point[], header: string, text: (key: string, values?: Record<string, string>) => string, said?: string): AskUser {
  return {
    renewed: true,
    questions: points.map(({ question, now, mended }, i) => ({
      header,
      question,
      ...(said && i === 0 ? { detail: said } : {}),
      multiSelect: false,
      options: (
        [
          ['review.ask.mended', mended],
          ['review.ask.now', now],
        ] as const
      ).map(([key, side]) => ({ label: text(key, { what: side.what }), ...(side.picture ? { picture: side.picture } : {}) })),
    })),
  }
}
// `count`: how many faults there are. What nobody answered is left to whoever made it, to mend as was proposed.
export function decided(points: Point[], card: AskUser, answers: Answer, count: number): Decision {
  const kept = points.map((_, i) => {
    const a = answers.find((x) => x.index === i)
    return !a?.other && a?.selected[0] === card.questions[i]!.options[1]!.label
  })
  // A fault shown in two points is only let go when both are.
  const held = new Set(points.flatMap((p, i) => (kept[i] ? [] : p.faults)))
  const keeps = [...new Set(points.flatMap((p) => p.faults))].filter((n) => n <= count && !held.has(n)).map((n) => n - 1)
  const said = points.flatMap((p, i) => {
    if (kept[i]) return []
    const other = answers.find((x) => x.index === i)?.other
    return [`${p.question} ${other ?? `${p.mended.what}${p.mended.picture ? `, as in ${p.mended.picture}` : ''}`}`]
  })
  return { goOn: said.length === 0, said: said.join(' / '), keeps }
}
