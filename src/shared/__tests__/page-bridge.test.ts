import { describe, expect, it } from 'vitest'
import { withBridge } from '../page-bridge.js'

describe('the bridge in front of a page', () => {
  it('goes before everything of the page but its doctype, which keeps the page out of quirks mode', () => {
    expect(withBridge('<!DOCTYPE html>\n<html><body>x</body></html>')).toMatch(/^<!DOCTYPE html><script>[^]*<\/script>\n<html><body>x<\/body><\/html>$/)
    expect(withBridge("<!-- Lin's looks -->\n<!doctype html><p>x</p>")).toMatch(/^<!-- Lin's looks -->\n<!doctype html><script>[^]*<\/script><p>x<\/p>$/)
    expect(withBridge('<p>x</p>')).toMatch(/^<script>[^]*<\/script><p>x<\/p>$/)
  })

  it('finds the doctype after many comments at once', () => {
    const html = `<!-- made by Art -->${'<p>x</p> <!-- one --> <!-- two -->'.repeat(30)}`
    const started = performance.now()
    expect(withBridge(html)).toMatch(/^<script>/)
    expect(performance.now() - started).toBeLessThan(50)
    expect(withBridge('<!-- a -->\n<!-- b --><!doctype html><p>x</p>')).toMatch(/^<!-- a -->\n<!-- b --><!doctype html><script>/)
  })
})
