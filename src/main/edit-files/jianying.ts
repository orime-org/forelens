import { randomUUID } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { lanesOf, lengthOf, type DraftEditor, type EditClip, type EditMedia, type EditPlan } from '../../shared/edit-plan.js'
import { mediaOf, scaleOf } from './common.js'

// The film as a draft of 剪映 or CapCut, the same program for China and for elsewhere: a folder among its drafts with
// two files of plain JSON, which it opens as a project of its own. After OpenFilm's jianying.mjs (NOTICE), which found
// out what the program reads. Times are in microseconds, rounded edge by edge, so that clips side by side share their cut.

const FOLDER: Record<DraftEditor, string> = { jianying: 'JianyingPro', capcut: 'CapCut' }

// The folder chosen in the program's settings, a file of Qt's: quotes and escapes are not part of the path, and the last
// of several lines counts.
function chosenFolder(settings: string): string | null {
  let section = 'General'
  let raw = ''
  for (const line of settings.split(/\r?\n/).map((l) => l.trim())) {
    const heading = /^\[(.*)\]$/.exec(line)
    if (heading) section = heading[1]!
    const entry = section === 'General' && /^currentCustomDraftPath\s*=\s*(.*)$/.exec(line)
    if (entry) raw = entry[1]!
  }
  const value = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw
  return (
    value.replace(/\\(?:x([0-9a-fA-F]{1,4})|(.))/g, (_, code: string | undefined, char: string) => (code ? String.fromCharCode(parseInt(code, 16)) : char)) ||
    null
  )
}

// Where the program keeps its drafts on this computer, null when it is not here.
export function draftsFolder(editor: DraftEditor, home: string, platform = process.platform, localAppData = process.env.LOCALAPPDATA): string | null {
  const base = platform === 'darwin' ? join(home, 'Movies') : platform === 'win32' ? (localAppData ?? join(home, 'AppData', 'Local')) : null
  if (!base) return null
  const user = join(base, FOLDER[editor], 'User Data')
  let chosen: string | null = null
  try {
    chosen = chosenFolder(readFileSync(join(user, 'Config', 'globalSetting'), 'utf8'))
  } catch {
    // it has saved no settings yet
  }
  return [chosen, join(user, 'Projects', 'com.lveditor.draft')].find((f) => f && statSync(f, { throwIfNoEntry: false })?.isDirectory()) ?? null
}

// The program on Windows reads and saves the draft under another name than the one on a Mac.
export const draftFile = (platform = process.platform): string => (platform === 'win32' ? 'draft_content.json' : 'draft_info.json')

const hex = (): string => randomUUID().replaceAll('-', '')
// 剪映 puts the draft's folder in its place, so the draft can be taken to another computer. CapCut wants the whole path.
const HERE = '##_draftpath_placeholder_0E685133-18CE-45ED-8CB8-2904A212EC80_##'
const PLATFORM = {
  jianying: { app_id: 3704, app_source: 'lv', app_version: '5.9.0', os: 'windows' },
  capcut: { app_id: 359289, app_source: 'cc', app_version: '5.9.0', os: 'windows' },
}
const MATERIALS =
  'ai_translates audio_balances audio_effects audio_fades audio_track_indexes audios beats canvases chromas color_curves common_mask digital_humans drafts effects flowers green_screens handwrites hsl images log_color_wheels loudnesses manual_deformations masks material_animations material_colors multi_language_refs placeholders plugin_effects primary_color_wheels realtime_denoises shapes smart_crops smart_relights sound_channel_mappings speeds stickers tail_leaders text_templates texts time_marks transitions video_effects video_trackings videos vocal_beautifys vocal_separations'.split(
    ' ',
  )
// Words of size 1 are this part of the picture's width tall, whatever its shape.
const SIZE_ONE = 1 / 173
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u

const round = (n: number): number => Math.round(n * 1e6) / 1e6

// `folder`: where the draft will lie, its media in media/, among the drafts of `drafts`.
export function jianyingDraft(
  plan: EditPlan,
  editor: DraftEditor,
  { name, folder, drafts, now }: { name: string; folder: string; drafts: string; now: number },
): { info: object; meta: object } {
  const mediaBy = mediaOf(plan)
  const us = (frame: number): number => Math.round((frame * 1e6) / plan.fps)
  const whole = (m: EditMedia): number => Math.round(m.seconds * 1e6)
  const span = (from: number, to: number): { start: number; duration: number } => ({ start: us(from), duration: us(to) - us(from) })
  const materials: Record<string, object[]> = Object.fromEntries(MATERIALS.map((k) => [k, []]))
  // What the program lists under its media, one entry a file, which each material names.
  const library: object[] = []
  const known = new Map<string, string>()
  const material = (media: EditMedia): string => {
    const before = known.get(media.id)
    if (before) return before
    const [id, entry] = [hex(), randomUUID().toUpperCase()]
    known.set(media.id, id)
    const [width, height] = [media.video?.width ?? 0, media.video?.height ?? 0]
    const inside = editor === 'jianying'
    const path = inside ? `${HERE}/media/${media.name}` : join(folder, 'media', media.name)
    const nowhere = { duration: -1, start: -1 }
    library.push({
      ...{ ai_group_type: '', create_time: -1, duration: whole(media), enter_from: 0, extra_info: media.name },
      ...{ file_Path: inside ? `./media/${media.name}` : path, height, id: entry, import_time: -1, import_time_ms: -1, item_source: 1 },
      ...{ material_color_tag: '', md5: '', metetype: media.video ? 'video' : 'music', roughcut_time_range: nowhere, sub_time_range: nowhere, type: 0, width },
    })
    const common = { category_id: '', category_name: 'local', duration: whole(media), id, local_material_id: entry, path }
    if (media.video)
      materials.videos!.push({
        ...{ ...common, audio_fade: null, check_flag: 63487, crop_ratio: 'free', crop_scale: 1, height, width },
        crop: {
          ...{ upper_left_x: 0, upper_left_y: 0, upper_right_x: 1, upper_right_y: 0 },
          ...{ lower_left_x: 0, lower_left_y: 1, lower_right_x: 1, lower_right_y: 1 },
        },
        ...{ material_id: id, material_name: media.name, media_path: '', type: 'video' },
      })
    else
      materials.audios!.push({
        ...{ ...common, app_id: 0, check_flag: 3, copyright_limit_type: 'none', effect_id: '', formula_id: '', music_id: id },
        ...{ name: media.name, source_platform: 0, type: 'extract_music', wave_points: [] },
      })
    return id
  }

  let layer = 0
  const segment = (fields: object): object => ({
    ...{ enable_adjust: true, enable_color_correct_adjust: false, enable_color_curves: true, enable_color_match_adjust: false },
    ...{ enable_color_wheels: true, enable_lut: true, enable_smart_color_adjust: false, last_nonzero_volume: 1, reverse: false },
    ...{ track_attribute: 0, track_render_index: 0, visible: true, id: hex(), common_keyframes: [], keyframe_refs: [] },
    ...{ speed: 1, volume: 1, is_tone_modify: false, render_index: layer, ...fields },
  })
  const track = (type: string, called: string, segments: object[], flag = 0): object => {
    layer++
    return { attribute: 0, flag, id: hex(), is_default_name: false, name: called, type, segments }
  }
  const settings = (scale: number, y = 0): object => ({
    clip: { alpha: 1, flip: { horizontal: false, vertical: false }, rotation: 0, scale: { x: scale, y: scale }, transform: { x: 0, y } },
    uniform_scale: { on: true, value: 1 },
  })
  // The stretch of its file a clip shows, as loud as it is heard; a loudness that changes counts on the file's clock.
  const played = (clip: EditClip, media: EditMedia): object => {
    const { start, duration } = span(clip.start, clip.end)
    const from = Math.max(0, Math.min(Math.round(clip.from * 1e6), whole(media) - duration))
    const speed = hex()
    materials.speeds!.push({ curve_speed: null, id: speed, mode: 0, speed: 1, type: 'speed' })
    const volume = round(clip.volume ?? 0)
    const still = { x: 0, y: 0 }
    const point = (k: { frame: number; volume: number }): object => ({
      ...{ curveType: 'Line', graphID: '', id: hex(), left_control: still, right_control: still },
      ...{ time_offset: from + us(clip.start + k.frame) - start, values: [round(k.volume)] },
    })
    return {
      material_id: material(media),
      target_timerange: { start, duration },
      source_timerange: { start: from, duration: Math.min(duration, whole(media) - from) },
      extra_material_refs: [speed],
      ...{ volume, last_nonzero_volume: volume || 1 },
      ...(clip.turns ? { common_keyframes: [{ id: hex(), material_id: '', property_type: 'KFTypeVolume', keyframe_list: clip.turns.map(point) }] } : {}),
    }
  }

  const pictures = plan.pictures.map((clip) => {
    const media = mediaBy(clip.media)
    // It first stands whole in the picture by itself.
    const { scale, fit } = scaleOf(plan, media.video!)
    return segment({ ...played(clip, media), ...settings(round(scale / fit)), hdr_settings: { intensity: 1, mode: 1, nits: 1000 } })
  })
  const tracks = [track('video', plan.title, pictures)]

  // Its own subtitles, which it lists and restyles together.
  const language = CJK.test(plan.subtitles.map((s) => s.text).join('')) ? 'zh-CN' : 'en-US'
  const task = `${hex().slice(0, 24)}_0_0`
  const unit = Math.min(plan.width, plan.height)
  const white = { alpha: 1, content: { render_type: 'solid', solid: { alpha: 1, color: [1, 1, 1] } } }
  const edge = [{ width: 0.06, content: { render_type: 'solid', solid: { alpha: 0.85, color: [0, 0, 0] } } }]
  const subtitle = ({ start, end, text }: EditPlan['subtitles'][number]): object => {
    // As the film draws them (engine/subtitles.ts): the second language smaller, the lowest line near the edge.
    const lines = text.split('\n').map((line, i) => ({ line, px: unit * (CJK.test(line) ? 0.062 : 0.058) * (i > 0 ? 0.8 : 1) }))
    const size = (px: number): number => round(px / (plan.width * SIZE_ONE))
    let at = 0
    const styles = lines.map(({ line, px }, i) => {
      const range = [at, (at += [...line].length + (i < lines.length - 1 ? 1 : 0))]
      return { range, fill: white, size: size(px), bold: false, italic: false, underline: false, strokes: edge }
    })
    const tall = lines.reduce((n, l) => n + l.px * 1.3, 0)
    const id = hex()
    const unsaid = { start_time: [], end_time: [], text: [] }
    materials.texts!.push({
      ...{ id, type: 'subtitle', add_type: 1, recognize_task_id: task, recognize_text: text, language, group_id: `${language}_${now}` },
      ...{ words: unsaid, current_words: unsaid, subtitle_keywords: { range: [] }, typesetting: 0, line_feed: 1, line_spacing: 0.25 },
      ...{ line_max_width: 0.9, force_apply_line_max_width: false, global_alpha: 1, text_alpha: 1, letter_spacing: 0 },
      // No box of a set size around the words: left out, each is read as 0.
      ...{ fixed_width: -1, fixed_height: -1, inner_padding: -1, sub_template_id: -1 },
      ...{ alignment: 1, check_flag: 15, font_size: size(lines[0]!.px), content: JSON.stringify({ styles, text }) },
    })
    const y = round(-1 + (2 * (unit * 0.04 + tall / 2)) / plan.height)
    return segment({ material_id: id, target_timerange: span(start, end), source_timerange: null, extra_material_refs: [], ...settings(1, y) })
  }
  for (const lane of lanesOf(plan.subtitles)) tracks.push(track('text', 'SRT', lane.map(subtitle), 1))

  for (const { name: called, clips } of plan.sounds)
    for (const lane of lanesOf(clips))
      tracks.push(
        track(
          'audio',
          called,
          lane.map((clip) => segment({ ...played(clip, mediaBy(clip.media)), clip: null, hdr_settings: null })),
        ),
      )

  const id = randomUUID().toUpperCase()
  const duration = us(lengthOf(plan))
  const platform = PLATFORM[editor]
  const tasks = plan.subtitles.length === 0 ? [] : [{ id: task, type: 10, language, content: '', remove_invalid_task_id: '', is_local_asr: false }]
  return {
    info: {
      canvas_config: { width: plan.width, height: plan.height, ratio: 'original' },
      color_space: 0,
      config: {
        ...{ adjust_max_index: 1, attachment_info: [], combination_max_index: 1, export_range: null, extract_audio_last_index: 1 },
        ...{ lyrics_recognition_id: '', lyrics_sync: true, lyrics_taskinfo: [], maintrack_adsorb: false, material_save_mode: 0 },
        ...{ multi_language_current: 'none', multi_language_list: [], multi_language_main: 'none', multi_language_mode: 'none' },
        ...{ original_sound_last_index: 1, record_audio_last_index: 1, sticker_max_index: 1, subtitle_keywords_config: null },
        ...{ subtitle_recognition_id: '', subtitle_sync: true, subtitle_taskinfo: tasks, system_font_list: [], video_mute: false, zoom_info_params: null },
      },
      ...{ cover: null, create_time: 0, duration, extra_info: null, fps: plan.fps, free_render_index_mode_on: false, group_container: null },
      ...{ id, keyframe_graph_list: [] },
      keyframes: { adjusts: [], audios: [], effects: [], filters: [], handwrites: [], stickers: [], texts: [], videos: [] },
      ...{ last_modified_platform: platform, platform, materials, mutable_config: null, name, new_version: '110.0.0', relationships: [] },
      ...{ render_index_track_mode_on: false, retouch_cover: null, source: 'default', static_cover_image_path: '', time_marks: null },
      ...{ tracks, update_time: 0, version: 360000 },
    },
    meta: {
      ...{ cloud_package_completed_time: '', draft_cloud_capcut_purchase_info: '', draft_cloud_last_action_download: false },
      ...{ draft_cloud_materials: [], draft_cloud_purchase_info: '', draft_cloud_template_id: '', draft_cloud_tutorial_info: '' },
      ...{ draft_cloud_videocut_purchase_info: '', draft_cover: plan.cover ? 'draft_cover.jpg' : '', draft_deeplink_url: '' },
      draft_enterprise_info: { draft_enterprise_extra: '', draft_enterprise_id: '', draft_enterprise_name: '', enterprise_material: [] },
      ...{ draft_fold_path: folder, draft_id: id, draft_is_ai_packaging_used: false, draft_is_ai_shorts: false, draft_is_ai_translate: false },
      ...{ draft_is_article_video_draft: false, draft_is_from_deeplink: 'false', draft_is_invisible: false },
      draft_materials: [0, 1, 2, 3, 6, 7, 8].map((type) => ({ type, value: type === 0 ? library : [] })),
      ...{ draft_materials_copied_info: [], draft_name: name, draft_new_version: '', draft_removable_storage_device: '' },
      ...{ draft_root_path: drafts, draft_segment_extra_info: [], draft_type: '', tm_draft_cloud_completed: '', tm_draft_cloud_modified: 0 },
      ...{ tm_draft_create: now * 1000, tm_draft_modified: now * 1000, tm_draft_removed: 0, tm_duration: duration },
    },
  }
}
