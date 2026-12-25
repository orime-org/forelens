import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import artDirection from './skills/art-direction/SKILL.md?raw'
import explainOnAPage from './skills/explain-on-a-page/SKILL.md?raw'
import referencePictures from './skills/reference-pictures/SKILL.md?raw'
import screenwriting from './skills/screenwriting/SKILL.md?raw'
import seedancePrompt from './skills/seedance-video-prompt/SKILL.md?raw'
import storyboard from './skills/storyboard/SKILL.md?raw'
import voicesAndSound from './skills/voices-and-sound/SKILL.md?raw'
import waysToGenerate from './skills/ways-to-generate/SKILL.md?raw'

// The skills that come with ForeLens, written where each program looks for a project's own: Claude Code reads
// .claude/skills, Codex reads .agents/skills.
const SKILLS = { 'art-direction': artDirection, 'explain-on-a-page': explainOnAPage, 'reference-pictures': referencePictures, screenwriting, 'seedance-video-prompt': seedancePrompt, storyboard, 'voices-and-sound': voicesAndSound, 'ways-to-generate': waysToGenerate }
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
    for (const [name, words] of Object.entries(SKILLS)) {
      const file = join(root, folder, name, 'SKILL.md')
      if (existsSync(file) && readFileSync(file, 'utf8') === words) continue
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, words)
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
