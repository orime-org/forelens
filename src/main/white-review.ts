import { createHash } from 'node:crypto'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { byKey, DIRECTOR, heldBackBy, ROUNDS, THINGS } from '../shared/review.js'
import { resolveSegments } from '../shared/edit-version.js'
import type { SceneBundle } from '../shared/scene-file.js'
import { basesIn, isCharacter, readLibrary } from '../shared/workspace/pictures.js'
import { inOwnWords } from './actors.js'
import type { Tool } from './agent-tools.js'
import { loadRecords } from './chat-log.js'
import { countShots, notBuiltClaim, outOfTurn } from './counting.js'
import { edges } from './clip-input.js'
import { filmText, planIn, sceneText, shotText } from './plan.js'
import { folder } from './film-review.js'
import { allSettled, judgeOpen, told, unjudged, type Judge, type Question } from './judging.js'
import type { AsActor } from './look-at-made.js'
import { wayOf } from './own-look.js'
import { asksOf, foundBy, ownerJudge, proposes, thingsWay, wholeFilm } from './owners.js'
import { calledIn } from './scene-claims.js'
import { brokenByItself, changesOf, ownReviews, reviewScene, type OwnReview } from './scene-review.js'
import { whoIsWhichColor } from './scene-words.js'
import { openIn, planProblem, sceneMark, tool, type Keep, type Studio } from './studio.js'

const OWN_WHITE = `What you look at is the white model: the scene as it stands in 3D before any clip is made, and what the camera of the clip is taken from. Judge only how the camera sees you in it: where it stands, how it moves, how near and how high it is, what it cuts off and what is in front of you. Everybody is a plain figure there or a pillar with a beak where they look: that nobody has a face, clothes, hands that grip, light or an expression is no fault, since pictures and words bring that into the clip. Where your face is and which way it is turned you see all the same. Somebody else has judged whether what happens could happen, and that is not asked of you. In "mend" say which shot it is and where its camera would stand, or how it would move, instead.`

const ownFile = (root: string, scene: string, name: string): string =>
  join(folder(root), `white-own-${createHash('sha256').update(`${scene}\n${name}`).digest('hex').slice(0, 16)}.json`)

// Who of the film the cameras of a scene see, with what was measured of them in the picture.
export function castIn(b: SceneBundle, plays: (name: string) => boolean): { name: string; facts: string[] }[] {
  const { framed } = changesOf(b)
  return Object.keys(b.scene.entities).flatMap((id) => {
    const name = [b.names[id] ?? id, id].find(plays)
    const facts = framed.filter((f) => f.includes(calledIn(b, id)))
    return b.scene.entities[id]!.kind === 'character' && name && facts.length > 0 ? [{ name, facts }] : []
  })
}

const THINGS_WHITE = `What you look at is the white model: the scene as it stands in 3D before any clip is made. Pictures and words bring colours, materials and light into the clip, so judge here only what stands where, how large it is, how it is turned, what is open, shut, on or off, and who holds it. That everything is plain and in flat colours is no fault. Somebody else has judged whether what happens could happen. In "mend" say which piece it is, where it has to stand or what size or state it has to have, and in which shot.`
const DIRECTOR_WHITE = `What you look at is the white model: the scene as it stands in 3D before any clip is made, with everybody as a plain figure or a pillar with a beak where they look. Faces, clothes, light and expression come with the clip. Judge what the staging, the cameras, the order and the length of the shots tell.`

// Everybody of the film seen in the scene looks at how its cameras have them, and the one who has the places and things at
// those; then, once nothing severe is left, the director at whether it is told. What is severe holds the scene back as
// what somebody else found does. Nothing is asked of who has looked at it before.
async function ownLooks(
  root: string,
  studio: Studio,
  scene: string,
  b: SceneBundle,
  meant: string[],
  keep: Keep,
  asActor: AsActor,
  signal: AbortSignal,
): Promise<{ open: string[]; said: string[]; failed: string[] }> {
  const library = readLibrary(loadRecords(root))
  const plan = planIn(loadRecords(root))
  const planned = planIn(loadRecords(root), [scene]).scenes[0]
  const mark = sceneMark(b)
  const segments = resolveSegments(b.cut, b.scene.lengthFrames)
  const stands = Object.entries(b.scene.entities).flatMap(([id, e]) =>
    e.kind === 'character' ? [] : [`${b.names[id] ?? id}, ${b.shapes[id]!.size.join(' x ')} m (width x height x depth)`],
  )
  const cast = [
    ...castIn(b, (name) => isCharacter(library, name)),
    { name: THINGS, facts: [stands.length > 0 ? `there stand ${stands.join('; ')}.` : 'nothing stands there.'] },
    { name: DIRECTOR, facts: changesOf(b).framed },
  ]
  // Who is not in the scene any more has nothing to say of it.
  const files = cast.map((c) => ownFile(root, scene, c.name))
  const before = ownReviews(root, scene)
  for (const o of before) if (!files.includes(o.file)) rmSync(o.file)
  const title = planned?.title ?? scene
  let drawn: Promise<string[]> | undefined
  // A row for each shot: as it begins, in its middle, as it ends. The same rows with everybody in their colour say who is who.
  const pictures = (): Promise<string[]> =>
    (drawn ??= (async () => {
      const all: string[] = []
      for (let i = 0; i < segments.length; i += 3) {
        const rows = segments.slice(i, i + 3)
        const frames = edges(rows)
        const shots: Uint8Array[] = []
        for (const frame of frames)
          shots.push(await studio.window({ kind: 'photographShot', root, sceneId: scene, camera: null, frame, over: null, at: null, color: true }))
        const what = `shot ${rows.map((_, k) => i + k + 1).join(', ')}: a row for each, as it begins, in its middle, as it ends`
        all.push(`${keep(`renders/${scene}/own-${i / 3 + 1}.jpg`, await studio.window({ kind: 'sheetOf', root, pictures: shots }))} (${what})`)
        all.push(
          `${keep(`renders/${scene}/own-${i / 3 + 1}-white.jpg`, await studio.window({ kind: 'whiteFrames', root, sceneId: scene, frames }))} (the same with everybody in their colour)`,
        )
      }
      return all
    })())
  const camera = (x: (typeof segments)[number]): string => {
    const c = b.cameras.find((k) => k.id === x.cameraId)
    const moves = c?.moves?.some((k) => k.frame > x.startFrame) && c.moves.some((k) => k.frame < x.endFrame)
    return `its camera ${moves ? 'moves' : 'stands still'}${c?.handheld ? ` and is carried by hand (${c.handheld})` : ''}`
  }
  const at = (f: number): string => (f / b.fps).toFixed(1)
  const one = async ({ name, facts }: (typeof cast)[number]): Promise<{ open: string; said: string; failed: string }> => {
    const file = ownFile(root, scene, name)
    const about =
      name === THINGS
        ? thingsWay(plan)
        : name === DIRECTOR
          ? wholeFilm(plan)
          : `You play ${name}: ${plan.shared.find((x) => x.name === name)?.words ?? ''}\n\nYour way through the film:\n${wayOf(plan, name)}`
    const questions: Question[] = asksOf({ name, of: 'white' }).map((text) => ({
      key: createHash('sha256').update(`${mark}\n${name}\n${text}`).digest('hex').slice(0, 16),
      text,
    }))
    const known = before.find((o) => o.file === file)?.review ?? unjudged('white', title)
    const look = (judge: Judge): ReturnType<typeof judgeOpen> =>
      judgeOpen({
        questions,
        known: { ...known, stage: 'white', title },
        own: { proposes: proposes(name) },
        keep: (kept, whole) => {
          mkdirSync(dirname(file), { recursive: true })
          const broken = kept.rounds >= ROUNDS ? 0 : heldBackBy(kept).length
          writeFileSync(file, JSON.stringify({ ...kept, mark: whole ? mark : '', broken, scene, by: name } satisfies OwnReview, null, 1))
        },
        instructions: `${ownerJudge(name)}\n\n${name === THINGS ? THINGS_WHITE : name === DIRECTOR ? DIRECTOR_WHITE : OWN_WHITE}`,
        message: async (asked) =>
          [
            about,
            '',
            `The scene "${title}", as the plan has it:`,
            ...(planned ? [filmText(plan), sceneText(planned)] : []),
            ...(meant.length > 0 ? ['', 'Meant so, with the reason; judge whether it holds:', ...meant.map((m) => `- ${m}`)] : []),
            '',
            'Its shots as they stand in 3D:',
            ...segments.map((x, k) => `- shot ${k + 1}, ${at(x.startFrame)}-${at(x.endFrame)} s: ${camera(x)}`),
            '',
            `Measured in them: ${facts.join(' ')}`,
            '',
            'Open these first:',
            ...(await pictures()).map((p) => `- ${p}`),
            `Who has which colour there: ${whoIsWhichColor(b)}.`,
            '',
            'Judge these:',
            ...asked.map((q) => `${q.n}. ${q.text}`),
          ].join('\n'),
        judge,
        signal,
      })
    if (allSettled(questions, { ...known, stage: 'white' })) {
      await look(() => Promise.reject(new Error('nothing is to be judged')))
      return { open: '', said: '', failed: '' }
    }
    let open = ''
    let failed = ''
    const said = await asActor(name, `${studio.text('review.stage.white')} · ${title}`, async (self) => {
      try {
        const found = await look(self)
        open = told(found.open)
        return inOwnWords([open, told(found.left)], found.proposed, studio.text)
      } catch (error) {
        failed = error instanceof Error ? error.message : String(error)
        throw error
      }
    })
    return {
      open: open && `${foundBy(name)}:\n${open}`,
      said: `${studio.text(`gen.looked.own${byKey(name)}`, { name })}\n${said}`,
      failed: failed && `${foundBy(name)}: ${failed}`,
    }
  }
  const results = await Promise.all(cast.filter((c) => c.name !== DIRECTOR).map(one))
  if (results.every((r) => !r.open && !r.failed)) results.push(await one(cast.at(-1)!))
  const all = (key: 'open' | 'said' | 'failed'): string[] => results.flatMap((r) => r[key] || [])
  return { open: all('open'), said: all('said'), failed: all('failed') }
}

export function reviewSceneTool(root: string, studio: Studio, judge: Judge, keep: Keep, asActor?: AsActor): Tool {
  return tool(
    'review_scene',
    'Has someone who did not build the scene judge whether it could have been filmed for real. ForeLens lists every change in it (each thing or person that moves, turns, sits, is taken, let go, opened or reached for) with where everything is as it begins and ends, and a fresh agent finds the cause of each and says which could not happen this way, and what would mend it; it also holds every planned shot against what the white model shows. ForeLens brings that agent itself: nobody has to be found or asked for it. Call it when check_scene has nothing open and the scene plays as it should; it takes a few minutes, and waits for the answer. A scene is judged once: only what could not happen, or contradicts the plan, is sent back, and what you change then goes on without a second look. Once nothing of that holds it back, everybody of the film seen in it looks at how the cameras have them, each in their own chat: a shot that keeps out of sight what they play there is sent back too, and what would only serve them better is a proposal to the director. At the same time the audiovisual agent looks at the place and the things, whether each is as in the other scenes and in the state the story has it in; and when nothing severe is left the director looks last, whether the scene is told, whether it feels as it should, and how it joins the scenes beside it. The whole white-model video is recorded, and a clip generated, only from a scene with nothing of that kind open. What it says of the causes is what the prompt of the video tells.',
    z.object({
      scene: z.string(),
      meant: z
        .array(z.string().min(1))
        .default([])
        .describe('What goes against nature because the story wants it, each with the reason, such as a ghost that opens the door; nothing else'),
    }),
    async ({ scene, meant }, signal) => {
      const b = studio.bundle(root, scene)
      const open = openIn(root, scene, b)
      if (open > 0) throw new Error(`check_scene has ${open} open for ${scene}; mend those first`)
      const unsettled = await planProblem(root, [scene], judge, signal)
      if (unsettled) throw new Error(unsettled)
      const planned = planIn(loadRecords(root), [scene]).scenes.flatMap((s) => s.shots.map(shotText))
      const early = outOfTurn((await countShots(studio, root, scene, b)) ?? [], planned.length)
      if (early.length > 0)
        throw new Error(
          `The film's list of things has these come later or go before:\n${early.map((x) => `- ${x}`).join('\n')}\nMove the thing out of the picture until then, or, when the list is wrong, have the director change it.`,
        )
      const said = await reviewScene({
        root,
        sceneId: scene,
        title: planIn(loadRecords(root), [scene]).scenes[0]?.title ?? scene,
        mark: sceneMark(b),
        bundle: b,
        meant,
        planned,
        claimed: notBuiltClaim(root, scene, b),
        looks: basesIn(readLibrary(loadRecords(root)), scene, Object.values(b.names)),
        judge,
        signal,
        pictures: async (frames) => {
          const files: string[] = []
          for (let i = 0; i < frames.length; i += 9)
            files.push(
              keep(
                `renders/${scene}/review-${i / 9 + 1}.jpg`,
                await studio.window({ kind: 'whiteFrames', root, sceneId: scene, frames: frames.slice(i, i + 9) }),
              ),
            )
          return files
        },
      })
      // The actors look at the scene as it goes on to the clip: not at one that is changed once more.
      if (!asActor || brokenByItself(root, scene) > 0) return said
      const own = await ownLooks(root, studio, scene, b, meant, keep, asActor, signal)
      if (own.failed.length > 0)
        throw new Error(
          `Nothing else keeps scene ${scene} from going on, but these could not look at what is theirs in it:\n${own.failed.join('\n')}\nCall review_scene again; what was judged is kept.`,
        )
      if (own.open.length > 0)
        return `Scene ${scene} does not hold for those who follow their own through the film:\n${own.open.join('\n')}\nMend it in the scene file; what is wrong in the file of the place, or in a model, goes to the audiovisual agent through the director. Run check_scene and review_scene again, and record it only then. What they propose besides is the director's to take.\n\n${own.said.join('\n\n')}`
      return own.said.length > 0
        ? `${said}\n\n${own.said.join('\n\n')}\n\nWhat they propose is the director's to take and holds nothing up: put it into your report word for word.`
        : said
    },
  )
}
