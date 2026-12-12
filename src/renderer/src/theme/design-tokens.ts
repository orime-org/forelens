import { parse } from 'yaml'

type Tree = Record<string, unknown>
interface Typography {
  fontFamily: string
  fontSize: string
  fontWeight: number | string
  lineHeight: number | string
  fontFeature?: string
}
interface Motion {
  duration: string
  timingFunction: string
}

const MODES = ['light', 'dark'] as const

// DESIGN.md keeps tokens in the front matter and in ```yaml blocks; together they form one tree.
function readTokens(designMd: string): Tree {
  const blocks: string[] = []
  const front = /^---\n([\s\S]*?)\n---/.exec(designMd)
  if (front?.[1]) blocks.push(front[1])
  for (const m of designMd.matchAll(/```yaml\n([\s\S]*?)```/g)) blocks.push(m[1]!)
  return Object.assign({}, ...blocks.map((b) => parse(b) as Tree)) as Tree
}

function vars(prefix: string, values: Record<string, unknown>): string[] {
  return Object.entries(values).map(([k, v]) => `  --${prefix}-${k}: ${String(v)};`)
}

export function renderTokensCss(designMd: string): string {
  const t = readTokens(designMd)
  const colors = (t.colors ?? {}) as Record<string, unknown>
  const shared = Object.fromEntries(Object.entries(colors).filter(([k]) => !(MODES as readonly string[]).includes(k)))
  const light = (colors.light ?? {}) as Record<string, string>
  const dark = (colors.dark ?? {}) as Record<string, string>
  const lightKeys = Object.keys(light).sort().join(',')
  const darkKeys = Object.keys(dark).sort().join(',')
  if (lightKeys !== darkKeys) throw new Error(`light and dark colour groups must name the same roles: light has ${lightKeys}; dark has ${darkKeys}`)

  const typography = Object.entries((t.typography ?? {}) as Record<string, Typography>).flatMap(([name, f]) => [
    `  --font-${name}: ${f.fontWeight} ${f.fontSize}/${f.lineHeight} ${f.fontFamily};`,
    ...(f.fontFeature ? [`  --font-${name}-feature: ${f.fontFeature};`] : []),
  ])
  const motion = Object.entries((t.motion ?? {}) as Record<string, Motion>).flatMap(([name, m]) => [
    `  --motion-${name}-duration: ${m.duration};`,
    `  --motion-${name}-easing: ${m.timingFunction};`,
  ])

  return [
    '/* Generated from DESIGN.md by `pnpm tokens`. Do not edit by hand. */',
    ':root {',
    '  color-scheme: light dark;',
    ...vars('color', shared),
    ...vars('color', light),
    ...vars('spacing', (t.spacing ?? {}) as Record<string, unknown>),
    ...vars('rounded', (t.rounded ?? {}) as Record<string, unknown>),
    ...typography,
    ...motion,
    '}',
    '@media (prefers-color-scheme: dark) {',
    '  :root {',
    ...vars('color', dark).map((l) => `  ${l}`),
    '  }',
    '}',
    '',
  ].join('\n')
}
