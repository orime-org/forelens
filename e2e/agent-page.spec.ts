import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { expect, test, type Frame, type Page } from '@playwright/test'
import { launch } from './launch.js'

// Shows `html` where the agent's page is, through the same door the window shows every page by.
async function showPage(win: Page, html: string, key = 'test'): Promise<Frame> {
  const frame = win.getByTestId('page-frame')
  const opened = async (): Promise<Frame> => (await (await frame.elementHandle())!.contentFrame())!
  if (!(await frame.isVisible())) {
    await win.getByTestId('notice-look').click()
    // The sample's own page is there before another takes its place, so its load is not taken for the other's.
    await (await opened()).locator('h1').waitFor()
  }
  await frame.evaluate(
    async (f, page) => {
      const loaded = new Promise((done) => f.addEventListener('load', done, { once: true }))
      ;(f as HTMLIFrameElement).src = await (window as unknown as { forelens: { showPage(key: string, html: string): Promise<string> } }).forelens.showPage(page.key, page.html)
      await loaded
    },
    { key, html },
  )
  return opened()
}

// Annotates at a place in the page and gives what the note says it is about.
async function noteAt(win: Page, x: number, y: number): Promise<string> {
  await win.getByTestId('page-annotate').click()
  await win.getByTestId('page-veil').click({ position: { x, y } })
  const quote = win.getByTestId('annotation-box').locator('.task-quote')
  await expect(win.getByTestId('annotation-text')).toBeVisible()
  return (await quote.count()) ? (await quote.innerText()) : ''
}

const pinY = async (win: Page): Promise<number> => (await win.getByTestId('pin-p6').boundingBox())!.y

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
    }
  })
  expect(reached).toEqual({ dom: 'blocked', app: 'blocked', ownApp: 'undefined', disk: 'blocked' })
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
  // The pin sits on the place that was clicked, and goes down with it when the page scrolls back up.
  const before = (await pin.boundingBox())!.y
  await page.evaluate(() => scrollTo(0, 0))
  await expect.poll(async () => (await pin.boundingBox())!.y - before).toBeCloseTo(50, 0)
  await app.close()
})

test('a note on an empty part of a page quotes nothing', async () => {
  const { app, win } = await launch()
  await win.getByTestId('notice-look').click()
  const veil = (await win.getByTestId('page-frame').boundingBox())!
  await (await (await win.getByTestId('page-frame').elementHandle())!.contentFrame())!.locator('h1').waitFor()
  expect(await noteAt(win, veil.width / 2, veil.height - 60)).toBe('')
  await app.close()
})

test("a page's own names, its slow pictures and its smooth scrolling leave the wheel and the pins alone", async () => {
  const slow = createServer((_request, response) => setTimeout(() => response.end(), 1500))
  await new Promise<void>((done) => slow.listen(0, '127.0.0.1', done))
  const picture = `http://127.0.0.1:${(slow.address() as AddressInfo).port}/a.png`
  const { app, win } = await launch()
  const pages = {
    'let scrollY': '<script>let scrollY = 0</script>',
    'const parent': '<script>const parent = document.body</script>',
    'function scrollBy': '<script>function scrollBy() {}</script>',
    'a slow picture': `<img src="${picture}">`,
    'smooth scrolling': '<style>html { scroll-behavior: smooth }</style>',
    'a scroller of its own': '<style>html, body { height: 100%; overflow: hidden } main { height: 100%; overflow: auto }</style>',
  }
  for (const [name, extra] of Object.entries(pages)) {
    await showPage(win, `<!doctype html><body style="margin:0"><main><div data-choice="red dress" style="height:400px">card</div><div style="height:3000px"></div></main>${extra}</body>`, name)
    const before = await pinY(win)
    await win.getByTestId('page-annotate').click()
    const veil = (await win.getByTestId('page-veil').boundingBox())!
    await win.mouse.move(veil.x + 30, veil.y + 100)
    for (let i = 0; i < 4; i++) await win.mouse.wheel(0, 25)
    await expect.poll(async () => before - (await pinY(win)), { message: name }).toBeCloseTo(100, 0)
    if (name === 'a slow picture') {
      await win.waitForTimeout(2000)
      expect(before - (await pinY(win)), 'after the picture arrived').toBeCloseTo(100, 0)
    }
    await win.mouse.click(veil.x + 30, veil.y + 100)
    await expect(win.getByTestId('annotation-box'), name).toContainText('red dress')
    await win.keyboard.press('Escape')
  }
  slow.close()
  await app.close()
})

test('a page keeps what it stores for the next time, apart from other pages, and shows frames and full screen', async () => {
  const inner = createServer((_request, response) => response.setHeader('content-type', 'text/html').end('<p>inner</p>'))
  await new Promise<void>((done) => inner.listen(0, '127.0.0.1', done))
  const { app, win } = await launch()
  const html = `<!-- made by Art --><!doctype html><h1>page</h1><iframe src="http://127.0.0.1:${(inner.address() as AddressInfo).port}/"></iframe><script>window.seen = localStorage.getItem('pick'); localStorage.setItem('pick', 'red')</script>`
  const seen = (page: Frame): Promise<string | null> => page.evaluate(() => (window as unknown as { seen: string | null }).seen)
  const first = await showPage(win, html, 'looks')
  expect(await seen(first)).toBeNull()
  await expect(first.frameLocator('iframe').locator('p')).toHaveText('inner')
  expect(await first.evaluate(() => document.compatMode)).toBe('CSS1Compat')
  const allowed = await first.evaluate(() => ['clipboard-write', 'fullscreen', 'camera', 'clipboard-read'].map((f) => (document as unknown as { featurePolicy: { allowsFeature(name: string): boolean } }).featurePolicy.allowsFeature(f)))
  expect(allowed).toEqual([true, true, false, false])
  expect(await seen(await showPage(win, html, 'board'))).toBeNull()
  expect(await seen(await showPage(win, html, 'looks'))).toBe('red')
  inner.close()
  await app.close()
})

test('a page that logs without end does not slow the app down', async () => {
  const { app, win } = await launch()
  let heard = 0
  win.on('console', () => heard++)
  await showPage(win, '<!doctype html><h1>busy</h1><script>setTimeout(() => { for (let i = 0; ; i++) console.log("step", i) }, 1000)</script>')
  await win.waitForTimeout(6000)
  const started = Date.now()
  await win.getByTestId('page-close').click()
  await expect(win.getByTestId('viewer')).toBeVisible()
  expect(Date.now() - started).toBeLessThan(1000)
  expect(heard).toBeLessThan(500)
  await app.close()
})

test('files that leave the page again, or are let go on it at once, leave the page working and are not lost', async () => {
  const { app, win } = await launch()
  const page = await showPage(win, '<!doctype html><body style="margin:0"><button id="b" style="width:100vw;height:100vh" onclick="this.textContent = +this.textContent + 1">0</button></body>')
  const inPage = await win.context().newCDPSession(page)
  const data = { items: [], files: [join(process.cwd(), 'src/renderer/src/sample/media/ref-lin.png')], dragOperationsMask: 1 }
  const drag = (...types: ('dragEnter' | 'dragOver' | 'dragCancel' | 'drop')[]): Promise<unknown> => Promise.all(types.map((type) => inPage.send('Input.dispatchDragEvent', { type, x: 50, y: 50, data })))
  await drag('dragEnter', 'dragOver', 'dragCancel')
  await expect(win.getByTestId('page-drop')).toBeVisible()
  const box = (await win.getByTestId('page-frame').boundingBox())!
  await win.mouse.move(box.x + 80, box.y + 80)
  await expect(win.getByTestId('page-drop')).toBeHidden()
  await win.mouse.click(box.x + 90, box.y + 90)
  await expect(page.locator('#b')).toHaveText('1')
  await drag('dragEnter', 'dragOver', 'drop')
  await expect(win.getByTestId('asset-drawer')).toContainText('ref-lin.png')
  await app.close()
})

test("a picture dragged about inside a page is the page's own", async () => {
  const { app, win } = await launch()
  const page = await showPage(win, '<!doctype html><body><img id="a" draggable="true" width="80" height="80" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="><div id="to" style="width:200px;height:200px">drop here</div></body>')
  // On Windows the system says such a drag carries a file; the events here say so on every system.
  const stopped = await page.evaluate(() => {
    const files = new DataTransfer()
    files.items.add(new File(['x'], 'a.gif'))
    document.getElementById('a')!.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: files }))
    const over = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: files })
    document.getElementById('to')!.dispatchEvent(over)
    return over.defaultPrevented
  })
  expect(stopped).toBe(false)
  await win.waitForTimeout(300)
  await expect(win.getByTestId('page-drop')).toHaveCount(0)
  await app.close()
})
