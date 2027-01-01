import { copyFile, mkdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, sep } from 'node:path'
import { EditPlanSchema, isDraftEditor, type Editor } from '../../shared/edit-plan.js'
import { exportName } from '../../shared/export-plan.js'
import { finalCutXml } from './final-cut.js'
import { draftFile, draftsFolder, jianyingDraft } from './jianying.js'
import { otioText } from './otio.js'
import { premiereXml } from './premiere.js'

// Saves the film as a project of an editing program: a new folder with every file it uses, in `beside`, or among the
// drafts of 剪映 or CapCut. It is put together under another name first, so nothing half done is ever found there.
// Returns what to open or show.
export async function saveEdit(editor: Editor, rawPlan: unknown, root: string | null, beside: string, home: string, now = new Date()): Promise<string> {
  const plan = EditPlanSchema.parse(rawPlan)
  const names = plan.media.map((m) => m.name.normalize().toLowerCase())
  if (new Set(names).size < names.length) throw new Error('two files of the edit have the same name')
  const drafts = isDraftEditor(editor) ? draftsFolder(editor, home) : null
  if (isDraftEditor(editor) && !drafts) throw new Error(`no drafts folder of ${editor} on this computer`)
  const parent = drafts ?? beside
  await mkdir(parent, { recursive: true })
  const wanted = exportName(plan.title, now, drafts ? '' : `-${editor}`)
  let name = wanted
  for (let n = 2; existsSync(join(parent, name)); n++) name = `${wanted}-${n}`
  const folder = join(parent, name)
  const making = join(parent, `.${name}.tmp`)
  const media = drafts ? join(making, 'media') : making
  const inside = root === null ? null : (await realpath(root)) + sep
  try {
    await mkdir(media, { recursive: true })
    for (const m of plan.media) {
      if (m.bytes) await writeFile(join(media, m.name), m.bytes)
      else {
        const from = inside && m.file ? await realpath(join(inside, m.file)) : null
        if (!from?.startsWith(inside!)) throw new Error(`not in the project folder: ${m.file}`)
        await copyFile(from, join(media, m.name))
      }
    }
    if (plan.srt && !drafts) await writeFile(join(making, plan.srt.name), plan.srt.text)
    let opens = ''
    if (isDraftEditor(editor)) {
      const { info, meta } = jianyingDraft(plan, editor, { name, folder, drafts: parent, now: now.getTime() })
      if (plan.cover) await writeFile(join(making, 'draft_cover.jpg'), plan.cover)
      await writeFile(join(making, draftFile()), JSON.stringify(info))
      await writeFile(join(making, 'draft_meta_info.json'), JSON.stringify(meta))
    } else {
      const [ending, text] =
        editor === 'finalcut' ? ['fcpxml', finalCutXml(plan, folder)] : editor === 'otio' ? ['otio', otioText(plan)] : ['xml', premiereXml(plan, folder)]
      opens = `${name}.${ending}`
      await writeFile(join(making, opens), text)
    }
    await rename(making, folder)
    return join(folder, opens)
  } catch (error) {
    await rm(making, { recursive: true, force: true })
    throw error
  }
}
