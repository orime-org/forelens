import { pathToFileURL } from 'node:url'
import { lanesOf, lengthOf, type EditClip, type EditMedia, type EditPlan } from '../../shared/edit-plan.js'
import { el, exact, framesIn, mediaOf, rateOf, ratesOf, scaleOf, takenOf, type Rate, type Xml } from './common.js'

// The film as Final Cut Pro 7 XML, which Premiere Pro and DaVinci Resolve import. After OpenFilm's nle.mjs (NOTICE):
// a stereo track is two tracks beside each other, each with one channel of the same file, and the clips of one moment
// are linked. It knows no subtitles; they are imported from their own file.
export function premiereXml(plan: EditPlan, folder: string): string {
  const mediaBy = mediaOf(plan)
  const sequence = rateOf(plan.fps)
  const truth = (yes: boolean): string => (yes ? 'TRUE' : 'FALSE')
  const rateXml = ({ base, ntsc }: Rate): Xml => el('rate', {}, [el('timebase', {}, base), el('ntsc', {}, truth(ntsc))])
  const timecode = (rate: Rate): Xml => el('timecode', {}, [rateXml(rate), el('string', {}, '00:00:00:00'), el('frame', {}, 0), el('displayformat', {}, 'NDF')])
  const channelsOf = (m: EditMedia): number => Math.min(2, m.audio?.channels ?? 1)

  const written = new Set<string>()
  // Whole the first time, by its name afterwards.
  const fileXml = (m: EditMedia): Xml => {
    if (written.has(m.id)) return el('file', { id: m.id })
    written.add(m.id)
    const rate = ratesOf(plan, m)
    return el('file', { id: m.id }, [
      el('name', {}, m.name),
      el('pathurl', {}, pathToFileURL(`${folder}/${m.name}`).href.replace('file:///', 'file://localhost/')),
      rateXml(rate),
      el('duration', {}, framesIn(m, exact(rate))),
      timecode(rate),
      el('media', {}, [
        ...(m.video
          ? [
              el('video', {}, [
                el('samplecharacteristics', {}, [
                  rateXml(rate),
                  el('width', {}, m.video.width),
                  el('height', {}, m.video.height),
                  el('anamorphic', {}, 'FALSE'),
                  el('pixelaspectratio', {}, 'square'),
                  el('fielddominance', {}, 'none'),
                ]),
              ]),
            ]
          : []),
        ...(m.audio
          ? [
              el('audio', {}, [
                el('samplecharacteristics', {}, [el('depth', {}, 16), el('samplerate', {}, m.audio.rate)]),
                el('channelcount', {}, m.audio.channels),
              ]),
            ]
          : []),
      ]),
    ])
  }

  const effect = (name: string, id: string, category: string, type: 'audio' | 'video', parameters: Xml[]): Xml =>
    el('filter', {}, [
      el('effect', {}, [
        el('name', {}, name),
        el('effectid', {}, id),
        el('effectcategory', {}, category),
        el('effecttype', {}, category),
        el('mediatype', {}, type),
        ...parameters,
      ]),
    ])
  const parameter = (id: string, name: string, range: [number, number] | null, value: Xml, turns: Xml[] = []): Xml =>
    el('parameter', {}, [
      el('parameterid', {}, id),
      el('name', {}, name),
      ...(range ? [el('valuemin', {}, range[0]), el('valuemax', {}, range[1])] : []),
      value,
      ...turns,
    ])
  const level = (clip: EditClip, media: EditMedia): Xml => {
    const fps = exact(ratesOf(plan, media))
    const { from } = takenOf(plan, clip, media, fps)
    const most = 3.98109
    const loud = (volume: number): string => Math.min(most, volume).toFixed(5)
    return effect('Audio Levels', 'audiolevels', 'audiolevels', 'audio', [
      parameter(
        'level',
        'Level',
        [0, most],
        el('value', {}, loud(clip.volume ?? 1)),
        clip.turns?.map((k) => el('keyframe', {}, [el('when', {}, from + Math.round((k.frame / plan.fps) * fps)), el('value', {}, loud(k.volume))])),
      ),
    ])
  }

  // Every track, with which clips of it belong to one another, before any of it is written: a link names the other's place.
  interface Placed {
    id: string
    clip: EditClip
    group: string
  }
  type Track = { type: 'video'; clips: Placed[] } | { type: 'audio'; channel: 1 | 2; of: number; clips: Placed[] }
  const pictures = plan.pictures.map((clip, i): Placed => ({ id: `v${i + 1}`, clip, group: `v${i + 1}` }))
  const stereo = (clips: Placed[]): Track[] => {
    const of = Math.max(...clips.map((p) => channelsOf(mediaBy(p.clip.media))))
    return ([1, 2] as const)
      .filter((channel) => channel <= of)
      .map((channel) => ({
        type: 'audio',
        channel,
        of,
        clips: clips.filter((p) => channelsOf(mediaBy(p.clip.media)) >= channel).map((p) => ({ ...p, id: `${p.id}-a${channel}` })),
      }))
  }
  const heard = pictures.filter((p) => p.clip.volume !== undefined && mediaBy(p.clip.media).audio)
  const laid = plan.sounds
    .flatMap((s) => lanesOf(s.clips))
    .map((lane, t) => lane.map((clip, i): Placed => ({ id: `s${t + 1}-${i + 1}`, clip, group: `s${t + 1}-${i + 1}` })))
  const audio = [...(heard.length > 0 ? [heard] : []), ...laid].flatMap(stereo)
  const tracks: Track[] = [{ type: 'video', clips: pictures }, ...audio]

  const places = new Map<string, Xml[]>()
  for (const track of tracks)
    for (const [i, { id, group }] of track.clips.entries()) {
      const index = track.type === 'video' ? 1 : audio.indexOf(track) + 1
      const link = el('link', {}, [
        el('linkclipref', {}, id),
        el('mediatype', {}, track.type),
        el('trackindex', {}, index),
        el('clipindex', {}, i + 1),
        ...(track.type === 'audio' ? [el('groupindex', {}, 1)] : []),
      ])
      places.set(group, [...(places.get(group) ?? []), link])
    }

  const clipXml = ({ id, clip, group }: Placed, track: Track): Xml => {
    const media = mediaBy(clip.media)
    const rate = ratesOf(plan, media)
    const { from, to } = takenOf(plan, clip, media, exact(rate))
    const links = places.get(group)!
    return el('clipitem', track.type === 'audio' ? { id, premiereChannelType: channelsOf(media) === 1 ? 'mono' : 'stereo' } : { id }, [
      el('name', {}, clip.name),
      el('enabled', {}, 'TRUE'),
      el('duration', {}, framesIn(media, exact(rate))),
      rateXml(rate),
      el('start', {}, clip.start),
      el('end', {}, clip.end),
      el('in', {}, from),
      el('out', {}, to),
      ...(track.type === 'video' ? [el('alphatype', {}, 'none'), el('pixelaspectratio', {}, 'square'), el('anamorphic', {}, 'FALSE')] : []),
      fileXml(media),
      ...(track.type === 'audio'
        ? [el('sourcetrack', {}, [el('mediatype', {}, 'audio'), el('trackindex', {}, track.channel)]), level(clip, media)]
        : [
            effect('Basic Motion', 'basic', 'motion', 'video', [
              parameter('scale', 'Scale', [0, 1000], el('value', {}, (scaleOf(plan, media.video!).scale * 100).toFixed(4))),
            ]),
          ]),
      ...(links.length > 1 ? links : []),
    ])
  }
  const trackXml = (track: Track): Xml =>
    el(
      'track',
      track.type === 'video'
        ? {}
        : { currentExplodedTrackIndex: track.channel - 1, totalExplodedTrackCount: track.of, premiereTrackType: track.of === 1 ? 'Mono' : 'Stereo' },
      [
        ...(track.type === 'audio' ? [el('outputchannelindex', {}, track.channel)] : []),
        ...track.clips.map((c) => clipXml(c, track)),
        el('enabled', {}, 'TRUE'),
        el('locked', {}, 'FALSE'),
      ],
    )

  const document = el('xmeml', { version: 4 }, [
    el('sequence', { id: 'sequence-1', explodedTracks: 'true' }, [
      el('name', {}, plan.title),
      el('duration', {}, lengthOf(plan)),
      rateXml(sequence),
      timecode(sequence),
      el('in', {}, -1),
      el('out', {}, -1),
      el('media', {}, [
        el('video', {}, [
          el('format', {}, [
            el('samplecharacteristics', {}, [
              rateXml(sequence),
              el('width', {}, plan.width),
              el('height', {}, plan.height),
              el('anamorphic', {}, 'FALSE'),
              el('pixelaspectratio', {}, 'square'),
              el('fielddominance', {}, 'none'),
            ]),
          ]),
          trackXml(tracks[0]!),
        ]),
        el('audio', {}, [
          el('numOutputChannels', {}, 2),
          el('format', {}, [el('samplecharacteristics', {}, [el('depth', {}, 16), el('samplerate', {}, 48000)])]),
          el(
            'outputs',
            {},
            [1, 2].map((i) => el('group', {}, [el('index', {}, i), el('numchannels', {}, 1), el('downmix', {}, 0), el('channel', {}, [el('index', {}, i)])])),
          ),
          ...audio.map(trackXml),
        ]),
      ]),
    ]),
  ])
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n${document.xml}\n`
}
