// How a day and time are written in lists: short, in the user's language and time zone.
export const timeFormat = (): Intl.DateTimeFormat =>
  new Intl.DateTimeFormat(document.documentElement.lang, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
