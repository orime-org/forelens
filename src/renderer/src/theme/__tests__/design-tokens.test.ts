import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { renderTokensCss } from '../design-tokens.js'

const root = join(import.meta.dirname, '../../../../..')
const designMd = readFileSync(join(root, 'DESIGN.md'), 'utf8')

const sample = `---
name: Sample
---

## Colors

\`\`\`yaml
colors:
  viewport: "#000000"
  light:
    surface: "#ffffff"
  dark:
    surface: "#111111"
\`\`\`

## Typography

\`\`\`yaml
typography:
  timecode:
    fontFamily: system-ui
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: '"tnum"'
spacing:
  md: 8px
rounded:
  sm: 4px
motion:
  state-change:
    duration: 100ms
    timingFunction: ease-out
\`\`\`
`

describe('renderTokensCss', () => {
  it('writes every token category as a CSS custom property', () => {
    const css = renderTokensCss(sample)
    expect(css).toContain('--color-viewport: #000000;')
    expect(css).toContain('--spacing-md: 8px;')
    expect(css).toContain('--rounded-sm: 4px;')
    expect(css).toContain('--font-timecode: 400 12px/1.4 system-ui;')
    expect(css).toContain('--font-timecode-feature: "tnum";')
    expect(css).toContain('--motion-state-change-duration: 100ms;')
    expect(css).toContain('--motion-state-change-easing: ease-out;')
  })

  it('uses the light group by default and the dark group when the system is dark', () => {
    const css = renderTokensCss(sample)
    const [base, dark] = css.split('@media (prefers-color-scheme: dark)')
    expect(base).toContain('--color-surface: #ffffff;')
    expect(dark).toContain('--color-surface: #111111;')
    expect(dark).not.toContain('--color-viewport')
  })

  it('refuses light and dark groups with different roles', () => {
    expect(() => renderTokensCss(sample.replace('    surface: "#111111"', '    panel: "#111111"'))).toThrow(/light and dark.*surface/)
  })
})

describe('the shipped tokens', () => {
  it('match DESIGN.md (run pnpm tokens after editing it)', () => {
    expect(readFileSync(join(root, 'src/renderer/src/theme/tokens.css'), 'utf8')).toBe(renderTokensCss(designMd))
  })

  it('are the only place an interface colour is written', () => {
    const files: string[] = []
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name)
        if (statSync(path).isDirectory()) walk(path)
        else if (/\.(css|tsx|html)$/.test(name) && !name.endsWith('tokens.css')) files.push(path)
      }
    }
    walk(join(root, 'src/renderer'))
    const offenders = files.filter((f) => /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })
})
