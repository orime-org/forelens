export const LOCALES = ['en', 'zh-CN', 'zh-TW', 'ja', 'ko'] as const
export type Locale = (typeof LOCALES)[number]
