import type { PhysicsProblem } from './physics.js'

type Translate = (key: string, values?: Record<string, string | number>) => string

// The words for a problem: what the rule is called, what was found, what the world allows and how to put it right.
export function problemText(p: PhysicsProblem, names: Record<string, string>, t: Translate): Record<'rule' | 'found' | 'limit' | 'fix', string> {
  const rounded = (n: number | undefined): number => Math.round((n ?? 0) * 100) / 100
  const values = { other: p.otherId ? (names[p.otherId] ?? p.otherId) : '', clip: p.clip ?? '', measured: rounded(p.measured), limit: rounded(p.limit), limitMin: rounded(p.limitMin) }
  const say = (part: string): string => t(`physics.${part}.${p.detail}`, values)
  return { rule: say('rule'), found: say('found'), limit: say('limit'), fix: say('fix') }
}
