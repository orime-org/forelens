export const LOCALES = ['en', 'zh-CN', 'zh-TW', 'ja', 'ko'] as const
export type Locale = (typeof LOCALES)[number]

// The first supported language in the user's order of preference; English otherwise.
export function pickLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const lower = tag.toLowerCase()
    if (lower.startsWith('zh')) return /hant|-tw|-hk|-mo/.test(lower) ? 'zh-TW' : 'zh-CN'
    const base = lower.split('-')[0]
    const hit = LOCALES.find((l) => l === base)
    if (hit) return hit
  }
  return 'en'
}
