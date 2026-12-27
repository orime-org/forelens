import { IntlMessageFormat } from 'intl-messageformat'
import en from '../../locales/en.json' with { type: 'json' }

const MESSAGES: Record<string, string> = en

// Text for agents, which is always English.
export const agentText = (key: string, values?: Record<string, string | number>): string =>
  new IntlMessageFormat(MESSAGES[key] ?? key, 'en').format(values) as string
