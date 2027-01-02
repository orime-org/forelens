import { z } from 'zod'
import { mediaOf } from '../shared/made-files.js'
import { TableSchema, PlanSchema, type ToolAnswer } from './agent-tools.js'
import { filmNotJudged, restingOn } from './film-library.js'
import { notHeldYet } from './studio.js'
import { sceneOrder } from './scene-order.js'
import { clipsToRemake, rowProblem, stillOld } from './row-check.js'
import { KeptLookSchema, StepSchema, withRemakes, type Step } from '../shared/workspace/records.js'
import { pieceNames } from '../shared/workspace/things.js'
import type { Judge } from './judging.js'
import { reviewLook, reviewPlan, reviewScript, wrongWith } from './film-review.js'
import { proposalsOpen } from './actors.js'
import { planIn, planOf } from './plan.js'
import { baseOf, fileOf, picturesOf, readLibrary } from '../shared/workspace/pictures.js'
import { listProblem, statesProblem, unreadIn } from '../shared/workspace/breakdown.js'
import { beingJudged } from './gateway.js'
import { loadRecords } from './chat-log.js'
import { existsSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import type { AgentRun, AgentEvent } from './agent-run.js'

// The film's plan, written once somebody who did not write it has judged it stage by stage.
export async function writePlan(run: AgentRun, raw: unknown, judge: Judge, signal: AbortSignal, emit: (event: AgentEvent) => void): Promise<ToolAnswer> {
  const args = PlanSchema.safeParse(raw)
  if (!args.success) return { text: z.prettifyError(args.error), error: true }
  const { plan, meant } = args.data
  const unread = unreadIn((raw as { plan: unknown }).plan, plan)
  if (unread.length > 0)
    return {
      text: `Nothing was written. These stand where nothing reads them, or in another shape: ${unread.join(', ')}. Each shot has its own "acting": [{"name", "does", "feels"}].`,
      error: true,
    }
  if (plan.original && (relative(run.cwd, resolve(run.cwd, plan.original)).startsWith('..') || !existsSync(resolve(run.cwd, plan.original))))
    return {
      text: `Nothing was written. There is no file ${plan.original} in the project: write the original into assets/originals first.`,
      error: true,
    }
  if (plan.scenes.length === 0) {
    if (!plan.original) return { text: 'Nothing was written: there are no scenes in it.', error: true }
    emit({ runId: run.runId, kind: 'plan', projectId: run.projectId, plan })
    return { text: 'The original is in its place in the project, and the user can read it there. Nothing else of the film was changed.' }
  }
  const silent = plan.scenes.flatMap((s) => s.shots.flatMap((shot, i) => (shot.acting ? [] : [`${s.title}, shot ${i + 1}`])))
  if (silent.length > 0)
    return {
      text: `Nothing was written. "acting" is missing in: ${silent.join('; ')}. It names everyone seen or heard in the shot with what they do and feel, and is empty when nobody is.`,
      error: true,
    }
  const unsaid = plan.scenes.filter((s) => !s.states).map((s) => s.title)
  if (unsaid.length > 0)
    return {
      text: `Nothing was written. "states" is missing in: ${unsaid.join('; ')}. It names every character, place and thing that looks otherwise in the scene than on their base picture, as [{"name", "state", "changes", "stays", "of", "shots", "pictured"}], and is empty when all look as on it.`,
      error: true,
    }
  const uncounted = plan.scenes.filter((s) => !s.comes || !s.goes).map((s) => s.title)
  if (uncounted.length > 0)
    return {
      text: `Nothing was written. "comes" or "goes" is missing in: ${uncounted.join('; ')}. "comes" names each thing that is brought into the scene or first turns up in it, as [{"name", "count", "shot" (the first it is there in), "why"}], and "goes" each that is taken out, used up or lost, with the last shot it is there in; both are empty when nothing does. What went stays gone, and what came stays, in the later scenes of that place.`,
      error: true,
    }
  const listed = listProblem(plan)
  if (listed) return { text: `Nothing was written. ${listed}`, error: true }
  const unclear = statesProblem(plan)
  if (unclear) return { text: `Nothing was written. ${unclear}`, error: true }
  const now = planIn(loadRecords(run.cwd))
  const { look } = KeptLookSchema.catch({}).parse(loadRecords(run.cwd) ?? {})
  const given = planOf(plan, look?.numbers)
  const library = readLibrary(loadRecords(run.cwd))
  const pictureOf = (name: string): string | undefined =>
    baseOf(library, name) ??
    picturesOf(library, name)
      .map((a) => fileOf(a.url!))
      .at(-1)
  const whole = {
    ...given,
    shared: given.shared.map((x) => ({ ...x, picture: pictureOf(x.name) })),
    style: given.style || now.style,
    music: given.music || now.music,
    scenes: given.scenes.map((s) => {
      const same = now.scenes.find((x) => x.title === s.title)
      return { ...s, light: s.light || (same?.light ?? ''), music: s.music || (same?.music ?? ''), place: s.place || (same?.place ?? '') }
    }),
  }
  // One stage after the other: nobody plans the look of a script that does not work, or shots in a look that is not settled.
  const small: string[] = []
  // The actors look at the shots in the same go, whether or not these hold.
  const proposed = (): string => (proposalsOpen(run.cwd) ? `\n\n${proposalsOpen(run.cwd)}` : '')
  for (const [stage, review] of [
    ['the script', reviewScript],
    ['the look and sound of the film', reviewLook],
    ['the shots', reviewPlan],
  ] as const) {
    const { open, left } = await review(run.cwd, whole, judge, meant, signal)
    if (open)
      return {
        text: `Nothing was written yet. Somebody who did not write it judged ${stage} and found:\n${open}\nSettle each in the words themselves and call write_plan again${stage === 'the shots' ? '' : '; what comes after it is judged once this holds'}. What only the user can decide, or what goes against something they asked for, you ask them.${proposed()}`,
      }
    if (left) small.push(left)
  }
  emit({ runId: run.runId, kind: 'plan', projectId: run.projectId, plan })
  const rests = restingOn(run.cwd, now, whole)
  return {
    text: `It is in the project, and the user can read it there.${small.length > 0 ? ` Noted, for when you next change it and not before; nothing waits for it:\n${small.join('\n')}` : ' Nothing in it is open.'}\n\nThe film's list of things as it stands now, each piece with the number it keeps:\n${given.scenes.flatMap((s) => (s.things ? [`- ${s.title}: ${pieceNames(s.things)}`] : [])).join('\n')}${rests ? `\n\n${rests}` : ''}${proposed()}`,
  }
}

// The rows somebody is looking at now, by project and title: a table written meanwhile does not have them looked at twice.
const underCheck = new Set<string>()

// The film's task table. The director says what is made; a row is done only once somebody who did not make it has looked
// at it, and what has to be made again because something was exchanged stays on it until it is. `names`: the crew's.
export async function writeTable(
  run: AgentRun,
  raw: unknown,
  names: string[],
  judge: Judge,
  signal: AbortSignal,
  emit: (event: AgentEvent) => void,
): Promise<ToolAnswer> {
  const args = TableSchema.safeParse(raw)
  if (!args.success) return { text: z.prettifyError(args.error), error: true }
  const { steps: before } = z
    .object({ steps: z.array(StepSchema).default([]) })
    .catch({ steps: [] })
    .parse(loadRecords(run.cwd) ?? {})
  const given = args.data.rows.map((r): Step => {
    const { remakes = before.find((s) => s.remakes && s.title === r.title)?.remakes, ...row } = r
    return {
      ...row,
      // A check that was cut short is taken up again.
      state: r.state === 'checking' ? 'done' : r.state,
      ...(r.files ? { files: r.files.map((f) => f.replace(/^\.\//, '')) } : {}),
      ...(remakes ? { remakes } : {}),
    }
  })
  const stranger = given.find((r) => r.who && !names.includes(r.who))
  if (stranger) return { text: `There is no agent named ${stranger.who}. The crew: ${names.join(', ')}.`, error: true }
  const missing = given
    .flatMap((r) => r.files ?? [])
    .find((f) => isAbsolute(f) || relative(run.cwd, join(run.cwd, f)).startsWith('..') || !existsSync(join(run.cwd, f)))
  if (missing) return { text: `There is no file ${missing} in the project folder; name it by its path in it.`, error: true }
  // The user judges what is made by looking at it and pinning notes on it, and is never kept waiting with it.
  const waits = given.find((r) => r.state === 'awaiting_user' && r.files?.some(mediaOf))
  if (waits)
    return {
      text: `"${waits.title}" does not wait for the user: only the script, the film's plan and, at the end, the whole film do. They see what is made in ForeLens and pin notes on it. When it is right by your own look, mark it done and go on at once with what comes next; when not, send it back.`,
      error: true,
    }
  const blind = given.find((r) => r.state === 'awaiting_user' && !r.files?.length && !r.shows?.length)
  if (blind)
    return {
      text: `"${blind.title}" gives the user nothing to look at. Say in shows what they agree to: script, plan, shots, or film for the finished film; or name its files.`,
      error: true,
    }
  const done = given.filter((r) => r.state === 'done')
  const unheld = run.studio && done.flatMap((r) => r.files ?? []).flatMap((f) => notHeldYet(run.studio!, run.cwd, f) ?? [])[0]
  if (unheld) return { text: unheld, error: true }
  const early = done.find((r) => r.files?.some((f) => beingJudged(run.cwd).includes(f)))
  if (early)
    return {
      text: `"${early.title}" is not done yet: somebody who did not make it is still looking at it. Their report comes by itself; go on with something else until then.`,
      error: true,
    }
  const faulty = done.flatMap((r) => (r.files ?? []).map((f) => [r.title, f] as const)).find(([, f]) => wrongWith(run.cwd, f))
  if (faulty)
    return {
      text: `"${faulty[0]}" is not done: somebody who did not make ${faulty[1]} found it wrong:\n${wrongWith(run.cwd, faulty[1])}\nHave it mended and made again. When the user has said that it is good as it is, put that down with accept_result first.`,
      error: true,
    }
  const old = done.find((r) => r.remakes && stillOld(run.cwd, r.remakes))
  if (old)
    return {
      text: `"${old.title}" is not done: ${stillOld(run.cwd, old.remakes!)}. Have it made again from what is in use now, and put the new one in its place.`,
      error: true,
    }
  // What the film still shows of something exchanged stands on the table whether or not it was written there.
  const owed = [...before.filter((s) => s.remakes && s.state !== 'done'), ...clipsToRemake(run.cwd, run)]
  const rows = withRemakes(
    given,
    owed.filter((o) => !given.some((r) => r.remakes === o.remakes)),
  )
  const added = rows.filter((r) => !given.includes(r))
  const unseen =
    rows.every((r) => r.state === 'done') || rows.some((r) => r.state === 'awaiting_user' && r.shows?.includes('film')) ? filmNotJudged(run.cwd) : null
  if (unseen) return { text: unseen, error: true }
  const settled = (r: Step): Step | undefined =>
    before.find((s) => s.state === 'done' && (s.files?.join() ?? s.title) === (r.files?.join() ?? r.title) && s.remakes === r.remakes)
  const mark = (r: Step): string => `${run.cwd}\n${r.title}`
  const made = rows.filter((r) => r.state === 'done' && !settled(r))
  const fresh = made.filter((r) => !underCheck.has(mark(r)))
  const steps = rows.map((r): Step =>
    made.includes(r) ? { ...r, state: 'checking' } : r.state === 'done' && settled(r)?.checked ? { ...r, checked: true } : r,
  )
  emit({ runId: run.runId, kind: 'steps', steps })
  const found: string[] = []
  // ponytail: three at a time, as with the plan.
  const queue = [...fresh]
  for (const r of fresh) underCheck.add(mark(r))
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let r = queue.shift(); r; r = queue.shift()) {
        // Stopped, or the one who looks could not start: the row must not stand as being looked at.
        const wrong = await rowProblem(run.cwd, run.studio, r, run.agentId, judge, signal).catch(
          (error: unknown) =>
            `The check did not come to an end: ${error instanceof Error ? error.message : String(error)}. Mark it done again to have it looked at.`,
        )
        underCheck.delete(mark(r))
        if (wrong) found.push(`"${r.title}" is not done; it is in_progress again:\n${wrong}`)
        emit({ runId: run.runId, kind: 'checked', projectId: run.projectId, title: r.title, holds: !wrong })
      }
    }),
  )
  return {
    text: [
      'The user sees the table now.',
      ...(run.studio ? [sceneOrder(run.studio, run.cwd)].filter(Boolean) : []),
      ...(fresh.length > found.length ? [`Checked by somebody who did not make it, and done: ${fresh.length - found.length} of ${fresh.length}.`] : []),
      ...found,
      ...[proposalsOpen(run.cwd)].filter(Boolean),
      ...(added.length > 0
        ? [
            `ForeLens put these in, since the film still shows what was made from something no longer in use. Hand each out, keep its \`remakes\` when you write the table, and mark it done when the new one stands in its place:\n${added.map((r) => `- ${r.title} (remakes: ${r.remakes})`).join('\n')}`,
          ]
        : []),
    ].join('\n\n'),
  }
}
