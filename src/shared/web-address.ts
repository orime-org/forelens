// A page an agent may open: http or https, and not this computer or a network only it can reach.
export function isPublicWebAddress(address: string): boolean {
  let url: URL
  try {
    url = new URL(address)
  } catch {
    return false
  }
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol)) return false
  // URL writes every form of an IPv4 address (0x7f.1, 2130706433) as four numbers, and an IPv6 one in brackets.
  const host = url.hostname.replace(/\.$/, '')
  if (host.startsWith('[')) return !/^\[(::|f[cd]|fe[89ab])/.test(host)
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return !/^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(host)
  return host.includes('.') && !/\.(local|localhost|internal|lan|home\.arpa)$/.test(host)
}

// Bing links to its results through an address of its own that carries the real one (u=a1 and base64url).
export function resultAddress(href: string): string {
  try {
    const url = new URL(href)
    const real =
      url.hostname.endsWith('bing.com') && url.searchParams.get('u')?.startsWith('a1')
        ? new TextDecoder().decode(Uint8Array.from(atob(url.searchParams.get('u')!.slice(2).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))
        : href
    return URL.canParse(real) ? real : href
  } catch {
    return href
  }
}

// Whether any of a search's results speaks of any word that was searched for. An engine that takes the search for a
// robot's answers with results about something else.
export function speaksOf(query: string, results: string[]): boolean {
  const words = [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(query.toLowerCase())]
    .filter((w) => w.isWordLike && w.segment.length > 1)
    .map((w) => w.segment)
  const all = results.join('\n').toLowerCase()
  return words.length === 0 || words.some((w) => all.includes(w))
}
