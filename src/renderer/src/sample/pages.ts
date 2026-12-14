import type { Text } from '../app/workspace.js'

// The sample's agent pages. A page runs no script and loads nothing from the network (design section 7), so the
// sample pages are plain HTML with inline styles; each card carries data-choice, the choice an annotation on it means.

const escape = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

const shell = (title: string, body: string): string =>
  `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><style>body{margin:0;padding:24px;font:14px/1.5 system-ui,sans-serif;background:#f6f4ef;color:#222}h1{font-size:20px;margin:0 0 16px}.cards{display:flex;gap:16px}.card{flex:1;background:#fff;border-radius:8px;padding:16px;box-shadow:0 1px 3px #0002}.swatch{height:120px;border-radius:6px;margin-bottom:12px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:6px 8px;text-align:left}</style></head><body><h1>${escape(title)}</h1>${body}</body></html>`

export function samplePageHtml(id: 'looks' | 'bio' | 'board', text: Text): string {
  const say = (key: string): string => escape(text(`sample.page.${id}.${key}`))
  if (id === 'looks') {
    const card = (n: number, color: string): string => `<div class="card" data-choice="${say(`choice${n}`)}"><div class="swatch" style="background:${color}"></div><b>${say(`name${n}`)}</b><p>${say(`desc${n}`)}</p></div>`
    return shell(text('sample.page.looks.title'), `<div class="cards">${card(1, '#a8473f')}${card(2, '#4f7a5a')}${card(3, '#3f5a8a')}</div>`)
  }
  if (id === 'bio') return shell(text('sample.page.bio.title'), `<p>${say('body1')}</p><p>${say('body2')}</p>`)
  const rows = [1, 2, 3].map((n) => `<tr><td>${say(`scene${n}`)}</td><td>${say(`shots${n}`)}</td></tr>`).join('')
  return shell(text('sample.page.board.title'), `<table><tr><th>${say('sceneHead')}</th><th>${say('shotsHead')}</th></tr>${rows}</table>`)
}
