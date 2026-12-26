import { readFileSync } from 'node:fs'
import { IntlMessageFormat } from 'intl-messageformat'
import { describe, expect, it } from 'vitest'
import { PROBLEM_DETAILS, type PhysicsProblem, type ProblemDetail } from '../physics.js'
import { problemText } from '../physics-text.js'

const load = (code: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`../../../locales/${code}.json`, import.meta.url), 'utf8')) as Record<string, string>
const translate = (code: string) => {
  const messages = load(code)
  return (key: string, values?: Record<string, string | number>): string => {
    if (messages[key] === undefined) throw new Error(`no message ${key} in ${code}`)
    return new IntlMessageFormat(messages[key]!, code).format(values) as string
  }
}
const problem = (detail: ProblemDetail, over: Partial<PhysicsProblem> = {}): PhysicsProblem => ({
  rule: PROBLEM_DETAILS[detail],
  detail,
  entityId: 'ann',
  otherId: 'bob',
  startFrame: 0,
  endFrame: 1,
  measured: 1,
  limit: 1,
  limitMin: 1,
  clip: 'walk',
  ...over,
})

describe('the words for a problem', () => {
  it.each(['en', 'zh-CN', 'zh-TW', 'ja', 'ko'])('are there for every kind of problem in %s', (code) => {
    for (const detail of Object.keys(PROBLEM_DETAILS) as ProblemDetail[]) {
      for (const [part, words] of Object.entries(problemText(problem(detail), { bob: 'Bob' }, translate(code)))) expect(words, `${detail} ${part}`).toBeTruthy()
    }
  })

  it('show how far past a limit something is, down to the millimetre', () => {
    const { found, limit } = problemText(problem('overlapsThing', { measured: 0.0534, limit: 0.05 }), { bob: 'Bob' }, translate('en'))
    expect([found, limit]).toEqual(['0.053 m into Bob', 'At most 0.05 m'])
  })
})
