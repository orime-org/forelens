import { describe, expect, it } from 'vitest'
import { withBridge } from '../page-bridge.js'

describe('the bridge in front of a page', () => {
  it('goes before everything of the page but its doctype, which keeps the page out of quirks mode', () => {
    expect(withBridge('<!DOCTYPE html>\n<html><body>x</body></html>')).toMatch(/^<!DOCTYPE html><script>[^]*<\/script>\n<html><body>x<\/body><\/html>$/)
    expect(withBridge('<p>x</p>')).toMatch(/^<script>[^]*<\/script><p>x<\/p>$/)
  })
})
