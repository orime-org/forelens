import { describe, expect, it } from 'vitest'
import { createTranslator, pickLocale, sceneLabel } from '../i18n.js'

describe('pickLocale', () => {
  it.each([
    [['zh-CN'], 'zh-CN'],
    [['zh-Hans-SG'], 'zh-CN'],
    [['zh-SG'], 'zh-CN'],
    [['zh-TW'], 'zh-TW'],
    [['zh-Hant-HK'], 'zh-TW'],
    [['zh-HK'], 'zh-TW'],
    [['ja-JP'], 'ja'],
    [['ko-KR'], 'ko'],
    [['fr-FR', 'ja'], 'ja'],
    [['fr-FR'], 'en'],
    [[], 'en'],
  ])('maps %j to %s', (preferred, expected) => {
    expect(pickLocale(preferred)).toBe(expected)
  })
})

describe('translator', () => {
  it('formats a message with values in the chosen language', () => {
    expect(createTranslator('en')('timeline.time', { current: '1.5', total: '10.0' })).toBe('1.5 / 10.0 s')
    expect(createTranslator('zh-CN')('timeline.play')).toBe('播放')
  })

  it('throws on a key that does not exist', () => {
    expect(() => createTranslator('en')('no.such.key')).toThrow(/no.such.key/)
  })
})

describe('sceneLabel', () => {
  const t = createTranslator('zh-CN')
  it('names a scene by its number and title', () => {
    expect(sceneLabel(t, 0, '读信')).toBe('第 1 场 · 读信')
  })
  it('names a scene by its number alone when the title is that number or empty', () => {
    expect(sceneLabel(t, 0, '第 1 场')).toBe('第 1 场')
    expect(sceneLabel(t, 1, '  ')).toBe('第 2 场')
  })
  it('keeps a title that names another number', () => {
    expect(sceneLabel(t, 1, '第 1 场')).toBe('第 2 场 · 第 1 场')
  })
})
