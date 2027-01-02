import { pathToFileURL } from 'node:url'
import { lanesOf, lengthOf, type EditClip, type EditPlan } from '../../shared/edit-plan.js'
import { el, exact, mediaOf, rateOf, scaleOf, type Rate, type Xml } from './common.js'

// Final Cut Pro finds its plainest title under this name on every Mac.
const TITLE = '.../Titles.localized/Bumper:Opener.localized/Basic Title.localized/Basic Title.moti'
const CONFORM: Record<number, string> = { 24: '23.98', 30: '29.97', 60: '59.94' }

// The film as FCPXML 1.10: the pictures one after another, each with its own sound, and the other sounds and the
// subtitles hung onto them. A clip that hangs onto another counts in that one's seconds. After OpenFilm's fcpxml.mjs
// (NOTICE).
export function finalCutXml(plan: EditPlan, folder: string): string {
  const mediaBy = mediaOf(plan)
  const rate = rateOf(plan.fps)
  const time = (count: number, { base, ntsc }: Rate = rate): string => (count === 0 ? '0s' : `${count * (ntsc ? 1001 : 1)}/${base * (ntsc ? 1000 : 1)}s`)
  const from = (clip: EditClip): number => Math.round(clip.from * plan.fps)
  const format = (id: string, width: number, height: number, r: Rate): Xml =>
    el('format', { id, frameDuration: time(1, r), width, height, colorSpace: '1-1-1 (Rec. 709)' })
  const all = [...plan.pictures, ...plan.sounds.flatMap((s) => s.clips)]
  const used = plan.media.filter((m) => all.some((c) => c.media === m.id))

  const volume = (clip: EditClip): Xml => {
    const decibels = (v: number): string => `${Math.max(-96, 20 * Math.log10(Math.max(v, 1e-5))).toFixed(2)}dB`
    if (!clip.turns) return el('adjust-volume', { amount: decibels(clip.volume ?? 1) })
    return el('adjust-volume', {}, [
      el('param', { name: 'amount' }, [
        el(
          'keyframeAnimation',
          {},
          clip.turns.map((k) => el('keyframe', { time: time(from(clip) + k.frame), value: decibels(k.volume) })),
        ),
      ]),
    ])
  }
  const hung = plan.pictures.map((): Xml[] => [])
  const onto = (frame: number): { at: number; to: Xml[] } => {
    const i = plan.pictures.findIndex((p) => frame < p.end)
    const on = plan.pictures[i]
    if (!on) throw new Error(`nothing is seen at frame ${frame}`)
    return { at: from(on) + frame - on.start, to: hung[i]! }
  }
  for (const [lane, clips] of plan.sounds.flatMap((s) => lanesOf(s.clips).map((l) => ({ name: s.name, clips: l }))).entries())
    for (const clip of clips.clips) {
      const { at, to } = onto(clip.start)
      const attributes = { ref: clip.media, name: clip.name, lane: -lane - 1, offset: time(at), start: time(from(clip)) }
      to.push(el('asset-clip', { ...attributes, duration: time(clip.end - clip.start), audioRole: clips.name }, [volume(clip)]))
    }
  const size = (48 * Math.min(plan.width, plan.height)) / plan.height
  const titles = lanesOf(plan.subtitles).flatMap((all, lane) => all.map((s) => ({ ...s, lane: lane + 1 })))
  for (const [i, s] of titles.entries()) {
    const { at, to } = onto(s.start)
    const style = `subtitle-${i + 1}`
    const look = { font: 'Helvetica', fontSize: size, fontColor: '1 1 1 1', strokeColor: '0 0 0 1', strokeWidth: -2, alignment: 'center' }
    to.push(
      el('title', { ref: 'title', name: s.text, lane: s.lane, offset: time(at), start: '0s', duration: time(s.end - s.start) }, [
        el('text', {}, [el('text-style', { ref: style }, s.text)]),
        el('text-style-def', { id: style }, [el('text-style', look)]),
        el('adjust-transform', { position: '0 -40' }),
      ]),
    )
  }

  const spine = plan.pictures.map((clip, i) => {
    const { video, audio } = mediaBy(clip.media)
    const own = rateOf(video!.fps)
    const silent = clip.volume === undefined || !audio
    const slowed =
      own.base === rate.base && own.ntsc === rate.ntsc
        ? []
        : [el('conform-rate', { scaleEnabled: 0, srcFrameRate: own.ntsc ? (CONFORM[own.base] ?? own.base) : own.base })]
    const { scale, fit } = scaleOf(plan, video!)
    return el(
      'asset-clip',
      {
        ref: clip.media,
        name: clip.name,
        offset: time(clip.start),
        start: time(from(clip)),
        duration: time(clip.end - clip.start),
        ...(silent ? { srcEnable: 'video' } : { audioRole: 'dialogue' }),
      },
      [...slowed, el('adjust-conform', { type: scale > fit ? 'fill' : 'fit' }), ...(silent ? [] : [volume(clip)]), ...hung[i]!],
    )
  })

  const resources = [
    format('film', plan.width, plan.height, rate),
    ...used.flatMap((m) => [
      ...(m.video ? [format(`format-${m.id}`, m.video.width, m.video.height, rateOf(m.video.fps))] : []),
      el(
        'asset',
        {
          id: m.id,
          name: m.name,
          start: '0s',
          duration: time(Math.max(Math.floor(m.seconds * exact(rate) + 0.05), ...all.filter((c) => c.media === m.id).map((c) => from(c) + c.end - c.start))),
          ...(m.video ? { hasVideo: 1, format: `format-${m.id}`, videoSources: 1 } : {}),
          ...(m.audio ? { hasAudio: 1, audioSources: 1, audioChannels: m.audio.channels, audioRate: m.audio.rate } : {}),
        },
        [el('media-rep', { kind: 'original-media', src: pathToFileURL(`${folder}/${m.name}`).href })],
      ),
    ]),
    ...(plan.subtitles.length > 0 ? [el('effect', { id: 'title', name: 'Basic Title', uid: TITLE })] : []),
  ]
  const document = el('fcpxml', { version: '1.10' }, [
    el('resources', {}, resources),
    el('library', {}, [
      el('event', { name: plan.title }, [
        el('project', { name: plan.title }, [
          el('sequence', { format: 'film', duration: time(lengthOf(plan)), tcStart: '0s', tcFormat: 'NDF', audioLayout: 'stereo', audioRate: '48k' }, [
            el('spine', {}, spine),
          ]),
        ]),
      ]),
    ]),
  ])
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n${document.xml}\n`
}
