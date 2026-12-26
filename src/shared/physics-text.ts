import type { PhysicsProblem } from './physics.js'

type Translate = (key: string, values?: Record<string, string | number>) => string

// The words for a problem: what the rule is called, what was found, what the world allows and how to put it right.
export function problemText(p: PhysicsProblem, names: Record<string, string>, t: Translate): Record<'rule' | 'found' | 'limit' | 'fix', string> {
  const values = {
    other: p.otherId ? (names[p.otherId] ?? p.otherId) : '',
    clip: p.clip ?? '',
    measured: p.measured ?? 0,
    limit: p.limit ?? 0,
    limitMin: p.limitMin ?? 0,
  }
  const say = (part: string): string => t(`physics.${part}.${p.detail}`, values)
  return { rule: say('rule'), found: say('found'), limit: say('limit'), fix: say('fix') }
}
