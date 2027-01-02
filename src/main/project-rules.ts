import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import artDirection from './skills/art-direction/SKILL.md?raw'
import drawnByCode from './skills/drawn-by-code/SKILL.md?raw'
import drawnMovement from './skills/drawn-movement/SKILL.md?raw'
import explainOnAPage from './skills/explain-on-a-page/SKILL.md?raw'
import fineEditing from './skills/fine-editing/SKILL.md?raw'
import referencePictures from './skills/reference-pictures/SKILL.md?raw'
import screenwriting from './skills/screenwriting/SKILL.md?raw'
import seedancePrompt from './skills/seedance-video-prompt/SKILL.md?raw'
import storyboard from './skills/storyboard/SKILL.md?raw'
import voicesAndSound from './skills/voices-and-sound/SKILL.md?raw'
import waysToGenerate from './skills/ways-to-generate/SKILL.md?raw'
import en from '../../locales/en.json' with { type: 'json' }
import ja from '../../locales/ja.json' with { type: 'json' }
import ko from '../../locales/ko.json' with { type: 'json' }
import zhCN from '../../locales/zh-CN.json' with { type: 'json' }
import zhTW from '../../locales/zh-TW.json' with { type: 'json' }
import { FILM_STYLES, STYLE_GROUPS } from '../shared/film-styles.js'
import { SHOT_GROUPS, SHOT_LIBRARY } from '../shared/shot-library.js'
import { WEAR, type WearShelf } from '../shared/wear.js'

// The skills that come with ForeLens, written where each program looks for a project's own: Claude Code reads
// .claude/skills, Codex reads .agents/skills.
const SKILLS = {
  'art-direction': artDirection,
  'drawn-by-code': drawnByCode,
  'drawn-movement': drawnMovement,
  'explain-on-a-page': explainOnAPage,
  'fine-editing': fineEditing,
  'reference-pictures': referencePictures,
  screenwriting,
  'seedance-video-prompt': seedancePrompt,
  storyboard,
  'voices-and-sound': voicesAndSound,
  'ways-to-generate': waysToGenerate,
}
// The styles as the agents read them. The user names one as their interface does, so every language's name is there.
const words = (key: string): string => (en as Record<string, string>)[key]!
const namesOf = (key: string): string => [...new Set([en, zhCN, zhTW, ja, ko].map((all) => (all as Record<string, string>)[key]!))].join(' / ')
const STYLES = [
  '# The styles that come with ForeLens',
  '',
  'Each: its id, its names, the look, and, for clips alone, how it moves. The look also says what places, people and light are like in it: SKILL.md, "Writing it down", says what of it goes into the style of a film.',
  ...STYLE_GROUPS.flatMap((group) => [
    '',
    `## ${words(`style.group.${group}`)}`,
    ...FILM_STYLES.filter((s) => s.group === group).flatMap((s) => {
      return ['', `### ${s.id}`, '', namesOf(`style.${s.id}`), '', s.look, '', `In motion: ${s.moves}`]
    }),
  ]),
  '',
].join('\n')
const SHOTS = [
  '# The shots that come with ForeLens',
  '',
  'Each: its id, its names, when it is used and how it is made. With "Camera: place_camera", that tool works out where the camera stands for it in a scene.',
  ...SHOT_GROUPS.flatMap((group) => [
    '',
    `## ${words(`shot.group.${group}`)}`,
    '',
    ...SHOT_LIBRARY.filter((s) => s.group === group).map(
      (s) => `- **${s.id}** (${namesOf(`shot.${s.id}`)}): ${s.words}${s.place ? ' Camera: place_camera.' : ''}`,
    ),
  ]),
  '',
].join('\n')
const wearList = (shelf: WearShelf, title: string): string =>
  [
    `# The ${title} that come with ForeLens`,
    '',
    'One line each: **its id** (its names; who it is cut for): what it is. It is long: search it for a word of a name or of what it looks like.',
    ...WEAR[shelf].groups.flatMap((group) => [
      '',
      `## ${words(`${shelf}.group.${group}`)}`,
      '',
      ...WEAR[shelf].all
        .filter((c) => c.group === group)
        .map((c) => `- **${c.id}** (${namesOf(`${shelf}.${c.id}`)}; ${c.kind ? `${namesOf(`${shelf}.kind.${c.kind}`)}; ` : ''}${c.who}): ${c.look}`),
    ]),
    '',
  ].join('\n')
const FILES = {
  ...Object.fromEntries(Object.entries(SKILLS).map(([name, text]) => [`${name}/SKILL.md`, text])),
  'art-direction/styles.md': STYLES,
  'art-direction/costumes.md': wearList('costume', 'costumes, hats and bags'),
  'art-direction/hairstyles.md': wearList('hair', 'hairstyles'),
  'storyboard/shots.md': SHOTS,
}
// Tells one set of the skills from another.
export const SKILLS_MARK = createHash('sha256').update(JSON.stringify(FILES)).digest('hex')
const SKILL_FOLDERS = ['.claude/skills', '.agents/skills']

// The project folder's own rules for the crew, read by both programs from the folder they work in: Codex reads
// AGENTS.md after the user's global one, and the closer file wins; Claude reads CLAUDE.md, which imports AGENTS.md.
// ForeLens owns the part between the markers and rewrites it on every run; what the user writes outside stays.
const BEGIN = '<!-- forelens:begin -->'
const END = '<!-- forelens:end -->'

const RULES = [
  BEGIN,
  '# ForeLens film project',
  '',
  'This folder is a ForeLens film project, and you are a member of its film crew. Your role and your tools come from ForeLens with every turn.',
  '',
  '- These project rules and the role ForeLens gives you come before any general instructions you have for software work (pull requests, deployments, code review rounds, status or self-assessment tables, report templates): those do not apply here.',
  '- Everything you change in this folder (scene files, models, notes) is film work, not a software project, even when it is JSON or takes a script to write: do not load coding rules, coding skills or work-discipline notes for it, also when other instructions ask you to before changing a project.',
  '- You talk with the user as a film collaborator, in the language of their latest message: say what you made, changed or need, plainly. Markdown is fine; no status tables, work-discipline sections or report headings unless the user asks for them.',
  '- Text the user will copy whole, such as a prompt, goes in a fenced block that opens with what it is, a few words in their language right after the backticks (```Video prompt).',
  '- Every file the user gave is kept in assets/originals: work from the copy there, name that path when you hand work over, and leave the copy as it is. When an older message names a path outside this folder, its copy is there under the same name with a short code added.',
  '- The user may add their own notes for the crew below this block; follow them.',
  END,
].join('\n')

export function writeProjectRules(root: string): void {
  for (const folder of SKILL_FOLDERS) {
    for (const [path, text] of Object.entries(FILES)) {
      const file = join(root, folder, path)
      if (existsSync(file) && readFileSync(file, 'utf8') === text) continue
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, text)
    }
  }
  const agents = join(root, 'AGENTS.md')
  const before = existsSync(agents) ? readFileSync(agents, 'utf8') : ''
  const start = before.indexOf(BEGIN)
  const stop = before.indexOf(END)
  const next = start >= 0 && stop > start ? `${before.slice(0, start)}${RULES}${before.slice(stop + END.length)}` : `${RULES}\n\n${before}`.trimEnd() + '\n'
  if (next !== before) writeFileSync(agents, next)
  const claude = join(root, 'CLAUDE.md')
  const imported = existsSync(claude) ? readFileSync(claude, 'utf8') : ''
  if (!/^@AGENTS\.md\s*$/m.test(imported)) writeFileSync(claude, imported ? `${imported.trimEnd()}\n\n@AGENTS.md\n` : '@AGENTS.md\n')
}
