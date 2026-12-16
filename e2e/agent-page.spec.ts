import { expect, test, type Frame, type Page } from '@playwright/test'
import { launch } from './launch.js'

// Shows `html` where the agent's page is, through the same door the window shows every page by.
async function showPage(win: Page, html: string): Promise<Frame> {
  await win.getByTestId('notice-look').click()
  const frame = win.getByTestId('page-frame')
  await expect(frame).toBeVisible()
  await frame.evaluate(async (f, content) => {
    const loaded = new Promise((done) => f.addEventListener('load', done, { once: true }))
    ;(f as HTMLIFrameElement).src = await (window as unknown as { forelens: { showPage(html: string): Promise<string> } }).forelens.showPage(content)
    await loaded
  }, html)
  return (await (await frame.elementHandle())!.contentFrame())!
}

test("an agent's page runs its own scripts", async () => {
  const { app, win } = await launch()
  const page = await showPage(win, '<!doctype html><button id="b">0</button><script>let n = 0; b.onclick = () => { b.textContent = eval("++n") }</script>')
  await page.locator('#b').click()
  await page.locator('#b').click()
  await expect(page.locator('#b')).toHaveText('2')
  await app.close()
})

test("an agent's page cannot reach the window, the app or the disk, and cannot lead the window or itself away", async () => {
  const { app, win } = await launch()
  const page = await showPage(win, '<!doctype html><h1>here</h1><a id="away" href="https://example.com/">away</a><a id="top" href="https://example.com/" target="_top">top</a>')
  const reached = await page.evaluate(async () => {
    const tryIt = async (run: () => unknown): Promise<string> => {
      try {
        return `reached: ${String(await run())}`
      } catch {
        return 'blocked'
      }
    }
    return {
      dom: await tryIt(() => parent.document.title),
      app: await tryIt(() => (parent as unknown as { forelens: unknown }).forelens),
      ownApp: String((window as unknown as { forelens?: unknown }).forelens),
      disk: await tryIt(async () => (await fetch('file:///etc/hosts')).text()),
      storage: await tryIt(() => localStorage.length),
    }
  })
  expect(reached).toEqual({ dom: 'blocked', app: 'blocked', ownApp: 'undefined', disk: 'blocked', storage: 'blocked' })
  const url = win.url()
  for (const id of ['away', 'top']) await page.evaluate((link) => document.getElementById(link)!.click(), id)
  await win.waitForTimeout(500)
  await expect(page.locator('h1')).toHaveText('here')
  expect(win.url()).toBe(url)
  await app.close()
})

test('a page whose script never ends leaves the rest of the app working', async () => {
  const { app, win } = await launch()
  // The loop starts a moment later: the test itself would wait for a page that is already busy.
  await showPage(win, '<!doctype html><p>busy</p><script>setTimeout(() => { for (;;); }, 1000)</script>')
  await win.waitForTimeout(1300)
  const started = Date.now()
  // Annotating asks the page what is under the pointer; a page that does not answer still gets its note.
  await win.getByTestId('page-annotate').click()
  await win.getByTestId('page-veil').click({ position: { x: 40, y: 40 } })
  await expect(win.getByTestId('annotation-box')).toBeVisible()
  await win.keyboard.press('Escape')
  await win.getByTestId('page-close').click()
  await expect(win.getByTestId('viewer')).toBeVisible()
  expect(Date.now() - started).toBeLessThan(5000)
  await app.close()
})

test("a note on an agent's page names the choice under the pointer, and the wheel still scrolls the page", async () => {
  const { app, win } = await launch()
  const page = await showPage(win, '<!doctype html><body style="margin:0"><div data-choice="red dress" style="height:200px"><b>card</b></div><div style="height:3000px">below</div></body>')
  await win.getByTestId('page-annotate').click()
  const veil = (await win.getByTestId('page-veil').boundingBox())!
  await win.mouse.move(veil.x + 30, veil.y + 100)
  await win.mouse.wheel(0, 50)
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(50)
  await win.mouse.click(veil.x + 30, veil.y + 100)
  await expect(win.getByTestId('annotation-box')).toContainText('red dress')
  await win.getByTestId('annotation-text').fill('this one')
  await win.getByTestId('annotation-send').click()
  const pin = win.locator('.page-body .pin').last()
  await expect(pin).toBeVisible()
  // The pin sits at the place in the page that was clicked, 150 px down it.
  expect((await pin.boundingBox())!.y).toBeGreaterThan(veil.y + 60)
  await page.evaluate(() => scrollTo(0, 0))
  await app.close()
})
