import { lanesOf, type EditClip, type EditPlan } from '../../shared/edit-plan.js'
import { exact, framesIn, mediaOf, ratesOf, takenOf } from './common.js'

// The film as OpenTimelineIO, which Kdenlive opens and DaVinci Resolve and the tools of studios read. It knows no
// loudness: that stands in the metadata. A file is named as it lies beside the document, since Kdenlive takes an
// address for a file name (after OpenFilm's otio.mjs, NOTICE).
export function otioText(plan: EditPlan): string {
  const mediaBy = mediaOf(plan)
  const range = (from: number, length: number, rate: number): object => ({
    OTIO_SCHEMA: 'TimeRange.1',
    start_time: { OTIO_SCHEMA: 'RationalTime.1', value: from, rate },
    duration: { OTIO_SCHEMA: 'RationalTime.1', value: length, rate },
  })
  const clipOf = (clip: EditClip): object => {
    const media = mediaBy(clip.media)
    const rate = exact(ratesOf(plan, media))
    const { from, to } = takenOf(plan, clip, media, rate)
    return {
      OTIO_SCHEMA: 'Clip.2',
      name: clip.name,
      enabled: true,
      active_media_reference_key: 'DEFAULT_MEDIA',
      media_references: {
        DEFAULT_MEDIA: {
          OTIO_SCHEMA: 'ExternalReference.1',
          name: media.name,
          target_url: media.name,
          available_range: range(0, framesIn(media, rate), rate),
          metadata: {},
        },
      },
      source_range: range(from, to - from, rate),
      effects: [],
      markers: [],
      metadata: { forelens: { volume: clip.volume ?? null, turns: clip.turns ?? [] } },
    }
  }
  const track = (kind: 'Video' | 'Audio', name: string, clips: EditClip[]): object => {
    const children: object[] = []
    let at = 0
    for (const clip of clips) {
      if (clip.start > at)
        children.push({
          OTIO_SCHEMA: 'Gap.1',
          name: '',
          enabled: true,
          source_range: range(0, clip.start - at, plan.fps),
          effects: [],
          markers: [],
          metadata: {},
        })
      children.push(clipOf(clip))
      at = clip.end
    }
    return { OTIO_SCHEMA: 'Track.1', name, kind, enabled: true, source_range: null, children, effects: [], markers: [], metadata: {} }
  }
  const heard = plan.pictures.filter((c) => c.volume !== undefined && mediaBy(c.media).audio)
  return JSON.stringify(
    {
      OTIO_SCHEMA: 'Timeline.1',
      name: plan.title,
      global_start_time: null,
      metadata: {},
      tracks: {
        OTIO_SCHEMA: 'Stack.1',
        name: 'tracks',
        enabled: true,
        source_range: null,
        children: [
          track('Video', 'V1', plan.pictures),
          ...(heard.length > 0 ? [track('Audio', 'A1', heard)] : []),
          ...plan.sounds.flatMap((s) => lanesOf(s.clips).map((lane) => track('Audio', s.name, lane))),
        ],
        effects: [],
        markers: [],
        metadata: {},
      },
    },
    null,
    2,
  )
}
