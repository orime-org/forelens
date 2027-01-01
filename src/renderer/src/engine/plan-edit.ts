import { ALL_FORMATS, BufferSource, Input } from 'mediabunny'
import {
  partsOf,
  shotClips,
  turnsUnder,
  type EditClip,
  type EditMedia,
  type EditPlan,
  type Joined,
  type LaidPiece,
  type Parts,
  type Piece,
  type SoundApart,
} from '../../../shared/edit-plan.js'
import { resolveSegments } from '../../../shared/edit-version.js'
import { duckFrom, levelOf, levelsAmong, LOUDEST, loudnessOf, peakOf, ratio, saidIn, spokenSpans, type Span } from '../../../shared/loudness.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { encodeWav, type Sound, type SoundTrack } from '../../../shared/sound.js'
import { plannedSpans, srtOf, wordsOf, type Cue, type Languages } from '../../../shared/subtitles.js'
import { cutsAmong } from '../../../shared/uneven.js'
import { channelsOf, soundOf } from './encode-pictures.js'
import { exportVideo } from './export-video.js'
import { filmSound, measureFrames, secondsOf, takeFrame } from './join-videos.js'

// A scene as it goes into the edit: its finished video, a file of the project or an address, or none when its preview
// stands in.
export interface EditScene {
  // What its files and clips are called.
  name: string
  film: string | null
  bundle: SceneBundle | null
  cues(said: Record<string, Span>): Cue[]
}
export interface EditSource {
  // A file of the project or an address.
  read(file: string): Promise<Uint8Array>
  // A sound of the timeline, and the file it is when it has one in the project.
  sound(sound: Sound): { file: string | null; read(): Promise<Uint8Array> }
  // The sound of a clip in its parts, or null when it cannot be had in parts; `spoken`: somebody speaks in it.
  apart(wav: Uint8Array, spoken: boolean): Promise<Record<keyof SoundApart, Uint8Array | null> | null>
  // Whether the files are in a project folder, where the main process takes them from.
  folder: boolean
  joined: Record<string, Joined>
}

// What editing programs all open; a sound in another format, or of a video, is written anew.
const SOUND_FILE = /\.(wav|mp3|m4a)$/i

// The tracks of a film in an editing program, from top to bottom. A finished clip's own sound lies on `dialogue`, on
// `ambience` without what is said, and on `music`; as one on `whole` when it cannot be taken apart.
const TRACKS = ['dialogue', 'whole', 'narration', 'ambience', 'sfx', 'music'] as const
export type EditTrack = (typeof TRACKS)[number]

// The film as an editing program has it: every shot a clip of the file it was made in, without a sound, and all that is
// heard on tracks of its own, as loud as in the exported film.
// ponytail: the files are read into memory one at a time, which is good for clips of a scene's length.
export async function planEdit(
  scenes: EditScene[],
  film: { title: string; fps: number; width: number; height: number },
  source: EditSource,
  words: { languages: Languages; tracks: Record<EditTrack, string>; preview: string },
  onProgress: (done: number) => void,
): Promise<EditPlan> {
  const { fps } = film
  const media = new Map<string, EditMedia>()
  const named = new Set<string>()
  const nameFor = (wanted: string, ending: string): string => {
    const stem = wanted.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'sound'
    let name = `${stem}${ending}`
    for (let n = 2; named.has(name.normalize().toLowerCase()); n++) name = `${stem}-${n}${ending}`
    named.add(name.normalize().toLowerCase())
    return name
  }
  const endingOf = (file: string, otherwise: string): string => /\.[A-Za-z0-9]{2,4}$/.exec(file)?.[0].toLowerCase() ?? otherwise
  const add = (key: string, name: string, facts: Pick<EditMedia, 'seconds' | 'video' | 'audio'>, from: { file: string } | { bytes: Uint8Array }): EditMedia => {
    const own = { id: `media-${media.size + 1}`, name, ...facts, ...from }
    media.set(key, own)
    return own
  }
  const keep = (file: string, bytes: Uint8Array): { file: string } | { bytes: Uint8Array } => (source.folder ? { file } : { bytes })

  const videoOf = async (key: string, name: string, bytes: Uint8Array, file: string | null): Promise<EditMedia> => {
    const known = media.get(key)
    if (known) return known
    const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) })
    const [video, audio] = [await input.getPrimaryVideoTrack(), await input.getPrimaryAudioTrack()]
    if (!video) throw new Error(`${name} has no picture in it`)
    const { averagePacketRate } = await video.computePacketStats(120)
    return add(
      key,
      nameFor(name, endingOf(file ?? '', '.mp4')),
      {
        seconds: await video.computeDuration(),
        video: { width: video.displayWidth, height: video.displayHeight, fps: averagePacketRate },
        ...(audio ? { audio: { channels: audio.numberOfChannels, rate: audio.sampleRate } } : {}),
      },
      file === null ? { bytes } : keep(file, bytes),
    )
  }
  const soundFile = (key: string, name: string, bytes: Uint8Array, file: string | null, sound: AudioBuffer): EditMedia => {
    const known = media.get(key)
    if (known) return known
    const facts = { seconds: sound.duration, audio: { channels: sound.numberOfChannels, rate: sound.sampleRate } }
    if (file && SOUND_FILE.test(file)) return add(key, nameFor(name, endingOf(file, '')), facts, keep(file, bytes))
    return add(key, nameFor(name, '.wav'), facts, { bytes: encodeWav(channelsOf(sound), sound.sampleRate) })
  }
  const stemOf = (file: string): string => file.replace(/^.*\//, '').replace(/\.[^.]+$/, '')

  // A clip that is laid on its scene, before it is known how loud the film's voices are.
  interface Laid {
    track: SoundTrack
    media: EditMedia
    name: string
    at: number
    from: number
    to: number
    volume: number
    // Its own level when it is a voice, else how loud it is as a whole.
    level: number | null
    loudness: number | null
    peak: number
    // What is heard in a voice laid under a finished clip.
    said?: { channels: Float32Array[]; rate: number }
  }
  // A part of what is heard in a clip, on the clip's own clock.
  interface OwnPart {
    track: EditTrack
    media: EditMedia
    channels: Float32Array[]
    rate: number
  }
  interface Shown {
    begins: number
    spoken: Span[]
    cuts: number[]
    pieces: (Piece & { media: EditMedia; level: number | null; peak: number; own: OwnPart[] })[]
    lines: (Span & { text: string })[]
    laid: Laid[]
    clips: EditClip[]
    cues: Cue[]
    name: string
  }
  // Every clip's sound is taken apart at the same time, since each takes a minute.
  const heardIn = new Map<string, ReturnType<EditSource['apart']>>()
  let sounding = 0
  let done = 0
  const step = (): void => onProgress(++done / (scenes.length + sounding))
  for (const scene of scenes) {
    if (!scene.film) continue
    const { pieces } = await partsOf(scene.film, source.joined, async (f) => secondsOf(await source.read(f)))
    for (const { file, heard } of pieces) {
      const sound = heard && !heardIn.has(file) ? await soundOf(await source.read(file)) : null
      if (!sound) continue
      sounding++
      const work = source.apart(encodeWav(channelsOf(sound), sound.sampleRate), !!scene.bundle && spokenSpans(scene.bundle.sounds, 1).length > 0)
      heardIn.set(
        file,
        // Without its parts the sound is still a clip by itself.
        work.catch(() => null).finally(step),
      )
    }
  }
  const ownParts = async (file: string, name: string, sound: AudioBuffer): Promise<OwnPart[]> => {
    const part = (track: EditTrack, heard: AudioBuffer): OwnPart => {
      const key = `${track} of ${file}`
      const channels = channelsOf(heard)
      const facts = { seconds: heard.duration, audio: { channels: heard.numberOfChannels, rate: heard.sampleRate } }
      const media_ = media.get(key) ?? add(key, nameFor(`${name}-${words.tracks[track]}`, '.wav'), facts, { bytes: encodeWav(channels, heard.sampleRate) })
      return { track, media: media_, channels, rate: heard.sampleRate }
    }
    const parts = await heardIn.get(file)
    if (!parts) return [part('whole', sound)]
    const read = async (of: keyof SoundApart): Promise<AudioBuffer | null> => parts[of] && (await soundOf(parts[of]))
    const [voice, rest, effects, music] = [await read('voice'), await read('rest'), await read('effects'), await read('music')]
    return [...(voice ? [part('dialogue', voice)] : []), part('ambience', effects ?? rest ?? sound), ...(music ? [part('music', music)] : [])]
  }

  const finished = async (scene: EditScene, file: string): Promise<Omit<Shown, 'begins' | 'clips'>> => {
    const spoken = scene.bundle ? spokenSpans(scene.bundle.sounds, scene.bundle.fps) : []
    const whole = await source.read(file)
    const parts: Parts = await partsOf(file, source.joined, async (f) => secondsOf(await source.read(f)))
    const pieces: Shown['pieces'] = []
    for (const [i, piece] of parts.pieces.entries()) {
      const bytes = piece.file === file ? whole : await source.read(piece.file)
      const own = await videoOf(piece.file, parts.pieces.length > 1 ? `${scene.name}-${i + 1}` : scene.name, bytes, piece.file)
      const sound = piece.heard && own.audio ? await soundOf(bytes) : null
      const heard = sound && channelsOf(sound).map((c) => c.subarray(piece.from * sound.sampleRate, piece.to * sound.sampleRate))
      const level = heard
        ? levelOf(
            heard,
            sound!.sampleRate,
            spoken.map((s) => ({ from: s.from - piece.at, to: s.to - piece.at })),
          )
        : null
      pieces.push({
        ...{ ...piece, heard: sound !== null, media: own, level, peak: heard ? peakOf(heard) : 0 },
        own: sound ? await ownParts(piece.file, parts.pieces.length > 1 ? `${scene.name}-${i + 1}` : scene.name, sound) : [],
      })
    }
    const laid: Laid[] = []
    for (const l of parts.laid satisfies LaidPiece[]) {
      const bytes = await source.read(l.file)
      const sound = await soundOf(bytes)
      if (!sound) continue
      const own = soundFile(`sound ${l.file}`, stemOf(l.file), bytes, l.file, sound)
      const loudness = loudnessOf(channelsOf(sound), sound.sampleRate)
      // A voice laid under the clip sets how loud the scene is, as loud as it was laid.
      const level = l.voice ? levelOf(channelsOf(sound), sound.sampleRate, [{ from: 0, to: sound.duration }]) : null
      laid.push({
        ...{ ...l, track: l.music ? 'music' : l.voice ? 'dialogue' : 'sfx', media: own, name: stemOf(l.file), loudness },
        ...{ level: level === null || l.volume <= 0 ? null : level - 20 * Math.log10(l.volume), peak: peakOf(channelsOf(sound)) },
        ...(l.voice ? { said: { channels: channelsOf(sound), rate: sound.sampleRate } } : {}),
      })
    }
    const planned = scene.bundle ? resolveSegments(scene.bundle.cut, scene.bundle.scene.lengthFrames).length - 1 : 0
    const cuts = planned > 0 ? cutsAmong(await measureFrames(whole), planned) : []
    const cues = scene.bundle ? scene.cues((await filmSound(whole, scene.bundle.sounds, scene.bundle.fps)).said) : []
    const lines = (scene.bundle?.sounds ?? []).flatMap((s) => {
      const own = cues.filter((c) => c.line === s.id)
      return own.length > 0 ? [{ from: own[0]!.from, to: own.at(-1)!.to, text: s.text ?? '' }] : []
    })
    return { name: scene.name, spoken, cuts, pieces, laid, cues, lines: lines.sort((a, b) => a.from - b.from) }
  }
  const standIn = async (scene: EditScene, bundle: SceneBundle, drawn: (p: number) => void): Promise<Omit<Shown, 'begins' | 'clips'>> => {
    const name = `${scene.name}-${words.preview}`
    const bytes = await exportVideo({ ...bundle, sounds: [] }, { kind: 'cut' }, {}, drawn, 'preview')
    const own = await videoOf(`preview ${scene.name}`, name, bytes, null)
    const laid: Laid[] = []
    const seconds: Record<string, number> = {}
    for (const s of bundle.sounds) {
      const { file, read } = source.sound(s)
      // One that cannot be read is left out, as the scene plays without it.
      const bytes = await read().catch(() => null)
      const sound = bytes && (await soundOf(bytes).catch(() => null))
      if (!sound) continue
      seconds[s.id] = sound.duration
      const voice = s.track === 'dialogue' || s.track === 'narration'
      const channels = channelsOf(sound)
      const called = voice && s.speaker ? `${scene.name}-${s.speaker}` : file ? stemOf(file) : `${scene.name}-${s.id}`
      laid.push({
        ...{ track: s.track, media: soundFile(file ?? `${scene.name} ${s.id}`, called, bytes, file, sound), name: s.text ?? called },
        ...{ at: s.startFrame / bundle.fps, from: 0, to: sound.duration, volume: 1 },
        level: voice ? levelOf(channels, sound.sampleRate, [{ from: 0, to: sound.duration }]) : null,
        loudness: loudnessOf(channels, sound.sampleRate),
        peak: peakOf(channels),
      })
    }
    const cuts = resolveSegments(bundle.cut, bundle.scene.lengthFrames)
      .slice(1)
      .map((s) => s.startFrame / bundle.fps)
    return {
      ...{ name, spoken: spokenSpans(bundle.sounds, bundle.fps), cuts, laid, lines: [] },
      pieces: [{ file: name, at: 0, from: 0, to: bundle.scene.lengthFrames / bundle.fps, heard: false, media: own, level: null, peak: 0, own: [] }],
      cues: scene.cues(plannedSpans(bundle.sounds, bundle.fps, seconds)),
    }
  }

  const shown: Shown[] = []
  let begins = 0
  for (const scene of scenes) {
    const own = scene.film ? await finished(scene, scene.film) : await standIn(scene, scene.bundle!, (p) => onProgress((done + p) / (scenes.length + sounding)))
    const clips = shotClips(
      own.pieces.map((p) => ({ ...p, media: p.media.id, seconds: p.media.seconds, name: own.name, volume: undefined })),
      own.cuts,
      begins,
      fps,
    )
    shown.push({ ...own, begins, clips })
    begins = clips.at(-1)!.end
    step()
  }

  // As the exported film is: every voice at the one level, and what has none moves with the scene it is in. Nothing keeps
  // an editing program from going too high, as an export is kept, so all of it is turned down by as much as the highest needs.
  const middle = levelsAmong([...shown.flatMap((s) => [...s.pieces, ...s.laid].map((p) => p.level)), null]).at(-1)!
  const pictures: EditClip[] = []
  let spare = 1
  const sounds = new Map<EditTrack, EditClip[]>()
  const lay = (track: EditTrack, clip: EditClip): void => void sounds.set(track, [...(sounds.get(track) ?? []), clip])
  for (const scene of shown) {
    const levels = [...scene.pieces, ...scene.laid].map((p) => p.level)
    const own = levels.some((l) => l !== null) ? levelsAmong([...levels, null]).at(-1)! : middle
    for (const clip of scene.clips) {
      const second = (clip.start - scene.begins + 0.5) / fps
      const piece = scene.pieces.findLast((p) => p.at <= second) ?? scene.pieces[0]!
      pictures.push(clip)
      // What is heard around the voices is cut with the picture, so that a shot can be moved or left out with its sound.
      const volume = ratio(piece.level ?? own)
      for (const { track, media } of piece.own) if (track === 'ambience' || track === 'whole') lay(track, { ...clip, media: media.id, volume })
    }
    // A voice is cut between two lines, never at a cut of the picture, since a line goes on over it; where nothing is said
    // there is no clip. `at`: the second of the scene at which second `from` of the voice is heard.
    const layVoice = (
      v: { media: EditMedia; channels: Float32Array[]; rate: number; at: number; from: number; to: number },
      name: string,
      volume: number,
    ): void => {
      const ends = v.at + v.to - v.from
      const between = scene.lines.slice(1).map((l, i) => (scene.lines[i]!.to + l.from) / 2)
      const edges = [v.at, ...between.filter((s) => s > v.at && s < ends), ends]
      for (const [i, edge] of edges.slice(0, -1).entries()) {
        const next = edges[i + 1]!
        const part = saidIn(v.channels, v.rate, { from: edge - v.at + v.from, to: next - v.at + v.from })
        if (!part) continue
        const start = scene.begins + Math.round((part.from - v.from + v.at) * fps)
        const end = Math.min(scene.clips.at(-1)!.end, start + Math.round((part.to - part.from) * fps))
        const said = scene.lines.filter((l) => (l.from + l.to) / 2 >= edge && (l.from + l.to) / 2 < next).map((l) => l.text)
        if (end > start) lay('dialogue', { media: v.media.id, name: said.join(' ') || name, start, end, from: part.from, volume })
      }
    }
    for (const piece of scene.pieces) {
      const volume = ratio(piece.level ?? own)
      if (piece.heard) spare = Math.min(spare, LOUDEST / (piece.peak * volume))
      for (const o of piece.own) {
        if (o.track === 'dialogue') layVoice({ ...piece, ...o }, scene.name, volume)
        if (o.track !== 'music') continue
        const start = scene.begins + Math.round(piece.at * fps)
        const end = Math.min(scene.clips.at(-1)!.end, start + Math.round((piece.to - piece.from) * fps))
        if (end > start) lay('music', { media: o.media.id, name: scene.name, start, end, from: piece.from, volume })
      }
    }
    const ends = scene.clips.at(-1)!.end
    for (const l of scene.laid) {
      const start = scene.begins + Math.round(l.at * fps)
      const end = Math.min(ends, start + Math.floor((l.to - l.from) * fps + 0.05))
      if (end <= start) continue
      const volume = l.volume * ratio(l.level ?? own)
      spare = Math.min(spare, LOUDEST / (l.peak * volume))
      if (l.said) {
        layVoice({ ...l, ...l.said }, l.name, volume)
        continue
      }
      const duck = l.track === 'music' && volume > 0 ? duckFrom(l.loudness, 20 * Math.log10(volume)) : 0
      const turns = turnsUnder(volume, duck, scene.spoken, l.at, end - start, fps)
      const clip = { media: l.media.id, name: l.name, start, end, from: l.from, volume, ...(turns ? { turns } : {}) }
      lay(l.track, clip)
    }
  }
  const lower = (c: EditClip): EditClip => ({
    ...c,
    ...(c.volume === undefined ? {} : { volume: c.volume * spare }),
    ...(c.turns ? { turns: c.turns.map((k) => ({ ...k, volume: k.volume * spare })) } : {}),
  })
  const cues = shown.flatMap((s) => s.cues.map((c) => ({ ...c, from: c.from + s.begins / fps, to: c.to + s.begins / fps })))
  const subtitles = cues
    .map((c) => ({
      start: Math.round(c.from * fps),
      end: Math.min(begins, Math.round(c.to * fps)),
      text: wordsOf(c, words.languages)
        .map((w) => w.text)
        .join('\n'),
    }))
    .filter((s) => s.text && s.end > s.start)
    .sort((a, b) => a.start - b.start)
  const first = scenes[0]?.film
  return {
    ...film,
    ...(first ? { cover: await takeFrame(await source.read(first), 0) } : {}),
    media: [...media.values()],
    pictures: pictures.map(lower),
    sounds: TRACKS.flatMap((track) => (sounds.has(track) ? [{ name: words.tracks[track], clips: sounds.get(track)!.map(lower) }] : [])),
    subtitles,
    srt: subtitles.length > 0 ? { name: nameFor(film.title, '.srt'), text: srtOf(cues, words.languages) } : null,
  }
}
