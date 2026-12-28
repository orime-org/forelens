import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Frame, type Page } from '@playwright/test'
import { launch } from './launch.js'
import { t } from './text.js'

// Shows `html` where the agent's page is, through the same door the window shows every page by. Each page has a key of
// its own unless a case names one: showing a key again ends the process it ran in before, which Playwright takes for a
// crash of the window.
let pages = 0
async function showPage(win: Page, html: string, key = `test-${pages++}`): Promise<Frame> {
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
      ;(f as HTMLIFrameElement).src = await (window as unknown as { forelens: { showPage(key: string, html: string): Promise<string> } }).forelens.showPage(
        page.key,
        page.html,
      )
      await loaded
    },
    { key, html },
  )
  const shown = await opened()
  // Until it is painted, a click on it goes to the window behind it.
  await shown.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  return shown
}

// The first note in the sample saves it as a project of the user's own, which loads the page again: said before a case
// puts a page of its own there.
async function ownFilm(win: Page): Promise<void> {
  await win.getByTestId('notice-look').click()
  const frame = win.getByTestId('page-frame')
  const before = await frame.getAttribute('src')
  await win.getByTestId('page-annotate').click()
  await win.getByTestId('page-veil').click({ position: { x: 20, y: 20 } })
  await win.getByTestId('annotation-text').fill('first')
  await win.getByTestId('annotation-send').click()
  await expect(win.getByTestId('agent-panel')).toContainText(t('sample.saved', { path: '' }))
  await expect(win.locator('.page-body .pin[title="first"]')).toBeVisible()
  await expect(frame).not.toHaveAttribute('src', before!)
  const now = (await frame.getAttribute('src'))!
  await expect.poll(() => win.frames().some((f) => f.url() === now)).toBe(true)
  await win
    .frames()
    .find((f) => f.url() === now)!
    .locator('h1')
    .waitFor()
}

// Annotates at a place in the page and gives what the note says it is about.
async function noteAt(win: Page, x: number, y: number): Promise<string> {
  await win.getByTestId('page-annotate').click()
  await win.getByTestId('page-veil').click({ position: { x, y } })
  const quote = win.getByTestId('annotation-box').locator('.task-quote')
  await expect(win.getByTestId('annotation-text')).toBeVisible()
  return (await quote.count()) ? await quote.innerText() : ''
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
  const page = await showPage(
    win,
    '<!doctype html><h1>here</h1><a id="away" href="https://example.com/">away</a><a id="top" href="https://example.com/" target="_top">top</a>',
  )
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
  await ownFilm(win)
  const page = await showPage(
    win,
    '<!doctype html><body style="margin:0"><div data-choice="red dress" style="height:200px"><b>card</b></div><div style="height:3000px">below</div></body>',
  )
  await win.getByTestId('page-annotate').click()
  const veil = (await win.getByTestId('page-veil').boundingBox())!
  await win.mouse.move(veil.x + 30, veil.y + 100)
  await win.mouse.wheel(0, 50)
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(50)
  await win.mouse.click(veil.x + 30, veil.y + 100)
  await expect(win.getByTestId('annotation-box')).toContainText('red dress')
  await win.getByTestId('annotation-text').fill('this one')
  await win.getByTestId('annotation-send').click()
  const pin = win.locator('.page-body .pin[title="this one"]')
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
  let rest: number | undefined
  for (const [name, extra] of Object.entries(pages)) {
    const page = await showPage(
      win,
      `<!doctype html><body style="margin:0"><main><div data-choice="red dress" style="height:400px">card</div><div style="height:3000px"></div></main>${extra}</body>`,
      name,
    )
    // The pin stays where the page before had scrolled it until the new page says it is at its top.
    if (rest === undefined) rest = await pinY(win)
    else await expect.poll(() => pinY(win), { message: name }).toBe(rest)
    const before = rest
    await win.getByTestId('page-annotate').click()
    const veil = (await win.getByTestId('page-veil').boundingBox())!
    await win.mouse.move(veil.x + 30, veil.y + 100)
    for (let i = 0; i < 4; i++) await win.mouse.wheel(0, 25)
    // A note made on the page's ground moves with the page; a part that scrolls by itself takes the wheel.
    if (name === 'a scroller of its own') await expect.poll(() => page.evaluate(() => document.querySelector('main')!.scrollTop)).toBe(100)
    else await expect.poll(async () => before - (await pinY(win)), { message: name }).toBeCloseTo(100, 0)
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
  const allowed = await first.evaluate(() =>
    ['clipboard-write', 'fullscreen', 'camera', 'clipboard-read'].map((f) =>
      (document as unknown as { featurePolicy: { allowsFeature(name: string): boolean } }).featurePolicy.allowsFeature(f),
    ),
  )
  expect(allowed).toEqual([true, true, false, false])
  expect(await seen(await showPage(win, html, 'board'))).toBeNull()
  expect(await seen(await showPage(win, html, 'looks'))).toBe('red')
  inner.close()
  await app.close()
})

test('a page that logs without end does not slow the app down', async () => {
  const { app, win } = await launch()
  const close = async (): Promise<number> => {
    const started = Date.now()
    await win.getByTestId('page-close').click()
    await expect(win.getByTestId('viewer')).toBeVisible()
    return Date.now() - started
  }
  // How long this machine takes with a page that does nothing.
  await showPage(win, '<!doctype html><h1>quiet</h1>')
  const quiet = await close()
  let heard = 0
  win.on('console', () => heard++)
  await showPage(win, '<!doctype html><h1>busy</h1><script>setTimeout(() => { for (let i = 0; ; i++) console.log("step", i) }, 1000)</script>')
  await win.waitForTimeout(6000)
  expect(await close()).toBeLessThan(quiet + 1000)
  expect(heard).toBeLessThan(500)
  await app.close()
})

test('files that leave the page again, or are let go on it at once, leave the page working and are not lost', async () => {
  const { app, win } = await launch()
  const page = await showPage(
    win,
    '<!doctype html><body style="margin:0"><button id="b" style="width:100vw;height:100vh" onclick="this.textContent = +this.textContent + 1">0</button></body>',
  )
  const inPage = await win.context().newCDPSession(page)
  const data = { items: [], files: [join(process.cwd(), 'src/renderer/src/sample/media/ref-lin.png')], dragOperationsMask: 1 }
  const drag = (...types: ('dragEnter' | 'dragOver' | 'dragCancel' | 'drop')[]): Promise<unknown> =>
    Promise.all(types.map((type) => inPage.send('Input.dispatchDragEvent', { type, x: 50, y: 50, data })))
  await drag('dragEnter', 'dragOver', 'dragCancel')
  await expect(win.getByTestId('page-drop')).toBeVisible()
  const box = (await win.getByTestId('page-frame').boundingBox())!
  await win.mouse.move(box.x + 80, box.y + 80)
  await expect(win.getByTestId('page-drop')).toBeHidden()
  // A click in the very moment the layer goes away can still land on it.
  await expect(async () => {
    await win.mouse.click(box.x + 90, box.y + 90)
    await expect(page.locator('#b')).not.toHaveText('0', { timeout: 500 })
  }).toPass({ timeout: 5000 })
  await drag('dragEnter', 'dragOver', 'drop')
  await expect(win.getByTestId('asset-library')).toContainText('ref-lin.png')
  await app.close()
})

test("a picture dragged about inside a page is the page's own", async () => {
  const { app, win } = await launch()
  const page = await showPage(
    win,
    '<!doctype html><body><img id="a" draggable="true" width="80" height="80" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="><div id="to" style="width:200px;height:200px">drop here</div></body>',
  )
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

// What the page frame shows, read by the app itself: a page in a loop does not answer the test's own probes.
// A page still loading has no body yet, and one being replaced fails to answer.
const shownText = (app: ElectronApplication): Promise<string> =>
  app.evaluate(async ({ BrowserWindow }) => {
    const frame = BrowserWindow.getAllWindows()[0]!.webContents.mainFrame.frames.find((f) => !f.isDestroyed() && f.url.startsWith('forelens-page:'))
    return frame
      ? String(
          await Promise.race([
            frame.executeJavaScript('document.body?.innerText').catch(() => '(replaced)'),
            new Promise((done) => setTimeout(() => done('(no answer)'), 500)),
          ]),
        )
      : '(no frame)'
  })

test('a page made again after it froze shows the new version, also after closing it', async () => {
  const { app, win } = await launch({ fresh: true })
  await win.getByTestId('notice-look').click()
  await expect.poll(() => shownText(app)).toContain(t('sample.page.looks.title'))
  // Run by the window itself: ending the old page's process makes Playwright give the window up for crashed.
  const inWindow = (script: string): Promise<unknown> =>
    app.evaluate(({ BrowserWindow }, code) => BrowserWindow.getAllWindows()[0]!.webContents.executeJavaScript(code), script)
  const show = (html: string): Promise<unknown> =>
    inWindow(
      `(async () => { const f = document.querySelector('[data-testid=page-frame]'); f.src = await window.forelens.showPage('looks', ${JSON.stringify(html)}) })()`,
    )
  const looping = '<!doctype html><h1>stuck</h1><script>setTimeout(() => { for (;;); }, 300)</script>'
  await show(looping)
  await new Promise((done) => setTimeout(done, 800))
  expect(await shownText(app)).toBe('(no answer)')
  await show('<!doctype html><h1>fixed</h1>')
  await expect.poll(() => shownText(app), { timeout: 5000 }).toBe('fixed')
  await show(looping)
  await new Promise((done) => setTimeout(done, 800))
  await inWindow(`document.querySelector('[data-testid=page-close]').click()`)
  for (const id of ['rail-filming', 'tab-output', 'page-button-looks']) {
    await inWindow(`document.querySelector('[data-testid=${id}]').click()`)
    await new Promise((done) => setTimeout(done, 300))
  }
  // The page opens as the window has it before the version made again takes its place.
  await expect.poll(() => shownText(app), { timeout: 5000 }).toContain(t('sample.page.looks.title'))
  await show('<!doctype html><h1>fixed again</h1>')
  await expect.poll(() => shownText(app), { timeout: 5000 }).toBe('fixed again')
  await Promise.race([app.close(), new Promise((done) => setTimeout(done, 5000))])
})

test('a pin stays on what it marks however the page scrolls or is drawn again', async () => {
  const { app, win } = await launch()
  await ownFilm(win)
  const layouts = {
    'a panel with a margin round it':
      '<main id="s" style="height:100vh;overflow:auto"><div style="height:200px"></div><p id="t" data-choice="CHOICE" style="height:60px">red</p><div style="height:3000px"></div></main>',
    'a header above a panel':
      '<header style="height:60px">head</header><main id="s" style="height:100vh;overflow:auto"><div style="height:200px"></div><p id="t" data-choice="CHOICE" style="height:60px">red</p><div style="height:3000px"></div></main>',
  }
  for (const [name, body] of Object.entries(layouts)) {
    const page = await showPage(win, `<!doctype html><body>${body.replace('CHOICE', name)}</body>`, name)
    // Boxes of things in the page are in window pixels, as the frame's own is.
    const frame = (await win.getByTestId('page-frame').boundingBox())!
    const target = { x: (await page.locator('#t').boundingBox())!.x - frame.x, y: (await page.locator('#t').boundingBox())!.y - frame.y }
    await win.getByTestId('page-annotate').click()
    await win.getByTestId('page-veil').click({ position: { x: target.x + 20, y: target.y + 20 } })
    await win.getByTestId('annotation-text').fill(name)
    await win.getByTestId('annotation-send').click()
    const pin = win.locator(`.page-body .pin[title="${name}"]`)
    const onTarget = async (): Promise<number> => {
      const [p, t] = [(await pin.boundingBox())!, (await page.locator('#t').boundingBox())!]
      return Math.round(p.y + p.height / 2 - (t.y + 20))
    }
    await expect.poll(onTarget, { message: name }).toBeLessThan(3)
    // The wheel while annotating reaches the part of the page under the pointer.
    await win.getByTestId('page-annotate').click()
    await win.mouse.move(frame.x + target.x + 20, frame.y + target.y + 20)
    await win.mouse.wheel(0, 120)
    await expect.poll(() => page.evaluate(() => document.getElementById('s')!.scrollTop), { message: name }).toBe(120)
    await win.getByTestId('page-annotate').click()
    await expect.poll(async () => Math.abs(await onTarget()), { message: name }).toBeLessThan(3)
    // Drawn again from the top: the pin goes back with it.
    await page.evaluate(() => {
      const s = document.getElementById('s')!
      s.replaceWith(s.cloneNode(true))
    })
    await expect.poll(async () => Math.abs(await onTarget()), { message: name }).toBeLessThan(3)
  }
  // A small list and a text field scrolled by the user leave other pins where they are.
  const page = await showPage(
    win,
    '<!doctype html><h1>title</h1><div id="l" style="width:200px;height:100px;overflow:auto"><div style="height:900px">x</div></div><textarea id="a" rows="2"></textarea>',
    'small',
  )
  const first = win.locator('.page-body .pin[title="first"]')
  const before = (await first.boundingBox())!.y
  await page.evaluate(() => void (document.getElementById('l')!.scrollTop = 200))
  await page.locator('#a').fill('1\n2\n3\n4\n5\n6\n7\n8\n9\n10')
  await win.waitForTimeout(300)
  expect((await first.boundingBox())!.y).toBe(before)
  await app.close()
})

test('what a note on a page quotes: a word in a drawing, nothing for empty space in a wrapper', async () => {
  const { app, win } = await launch()
  await showPage(win, '<!doctype html><svg width="600" height="200"><text x="20" y="60" font-size="40">Lin by the window</text></svg>', 'svg')
  expect(await noteAt(win, 60, 50)).toBe('Lin by the window')
  await win.keyboard.press('Escape')
  await showPage(win, '<!doctype html><body><div id="app" style="min-height:100vh"><h1>Costumes for Lin</h1><p>red dress</p></div></body>', 'wrapper')
  const frame = (await win.getByTestId('page-frame').boundingBox())!
  expect(await noteAt(win, frame.width / 2, frame.height - 60)).toBe('')
  await app.close()
})

test('going back from one page to the one before does not leave an empty frame', async () => {
  const { app, win } = await launch()
  await win.getByTestId('notice-look').click()
  await expect.poll(() => shownText(app)).toContain(t('sample.page.looks.title'))
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('tab-output').click()
  await win.getByTestId('page-button-bio').click()
  await expect(win.getByTestId('page-view')).toContainText(t('sample.page.bio.title'))
  await expect.poll(() => shownText(app)).toContain(t('sample.page.bio.title'))
  // The mouse's back button, then a page that goes back by itself.
  const box = (await win.getByTestId('page-frame').boundingBox())!
  const cdp = await win.context().newCDPSession(win)
  for (const type of ['mousePressed', 'mouseReleased'] as const)
    await cdp.send('Input.dispatchMouseEvent', { type, x: box.x + 50, y: box.y + 50, button: 'back', clickCount: 1 })
  await win.waitForTimeout(800)
  expect(await shownText(app)).toContain(t('sample.page.bio.title'))
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]!
      .webContents.mainFrame.frames.find((f) => f.url.startsWith('forelens-page:'))!
      .executeJavaScript('history.back()'),
  )
  await win.waitForTimeout(800)
  expect(await shownText(app)).toContain(t('sample.page.bio.title'))
  await app.close()
})

test('files over a page are taken, after a card was dragged on it, and over a frame inside it', async () => {
  const inner = createServer((_request, response) => response.setHeader('content-type', 'text/html').end('<p>map</p>'))
  await new Promise<void>((done) => inner.listen(0, '127.0.0.1', done))
  const { app, win } = await launch()
  const data = { items: [], files: [join(process.cwd(), 'src/renderer/src/sample/media/ref-lin.png')], dragOperationsMask: 1 }
  const page = await showPage(win, '<!doctype html><div id="b"><p id="c" draggable="true">card</p></div>', 'board')
  // A card dragged and the board drawn again on its drop: the card's dragend never comes.
  await page.evaluate(() => {
    document.getElementById('c')!.dispatchEvent(new DragEvent('dragstart', { bubbles: true }))
    document.getElementById('b')!.innerHTML = '<p>redrawn</p>'
  })
  const frame = (await win.getByTestId('page-frame').boundingBox())!
  // The page learns the card's drag is over from the pointer moving on it, and the files come only once it has. A page
  // just shown may not take input yet, so the pointer keeps moving until the page has seen it.
  await page.evaluate(() => addEventListener('pointermove', () => void ((globalThis as { moved?: boolean }).moved = true), { capture: true }))
  let step = 0
  await expect
    .poll(async () => {
      step += 1
      await win.mouse.move(frame.x + 100 + (step % 2) * 40, frame.y + 100 + (step % 2) * 40)
      return page.evaluate(() => (globalThis as { moved?: boolean }).moved === true)
    })
    .toBe(true)
  const inPage = await win.context().newCDPSession(page)
  for (const type of ['dragEnter', 'dragOver'] as const) await inPage.send('Input.dispatchDragEvent', { type, x: 50, y: 50, data })
  await expect(win.getByTestId('page-drop')).toBeVisible()
  await win.getByTestId('page-close').click()
  await showPage(
    win,
    `<!doctype html><body style="margin:0"><iframe style="border:0;width:100vw;height:100vh" src="http://127.0.0.1:${(inner.address() as AddressInfo).port}/"></iframe></body>`,
    'map',
  )
  // Files come into the window over its bar first, and on over the page.
  const bar = (await win.locator('.page-bar').boundingBox())!
  const cdp = await win.context().newCDPSession(win)
  const at = (type: 'dragEnter' | 'dragOver' | 'drop', x: number, y: number): Promise<unknown> => cdp.send('Input.dispatchDragEvent', { type, x, y, data })
  await at('dragEnter', bar.x + 50, bar.y + 10)
  await at('dragOver', bar.x + 50, bar.y + 10)
  await expect(win.getByTestId('page-drop')).toBeVisible()
  const box = (await win.getByTestId('page-frame').boundingBox())!
  await at('dragOver', box.x + box.width / 2, box.y + box.height / 2)
  await at('drop', box.x + box.width / 2, box.y + box.height / 2)
  await expect(win.getByTestId('asset-library')).toContainText('ref-lin.png')
  inner.close()
  await app.close()
})

test('a pin is shown only where its element can be seen, and finds its words again after the page changes', async () => {
  const { app, win } = await launch()
  await ownFilm(win)
  const noteOn = async (page: Frame, selector: string, text: string): Promise<void> => {
    const frame = (await win.getByTestId('page-frame').boundingBox())!
    const box = (await page.locator(selector).boundingBox())!
    await win.getByTestId('page-annotate').click()
    await win.getByTestId('page-veil').click({ position: { x: box.x - frame.x + 10, y: box.y - frame.y + 8 } })
    await win.getByTestId('annotation-text').fill(text)
    await win.getByTestId('annotation-send').click()
  }
  const pin = (text: string) => win.locator('.page-body .pin').filter({ has: win.locator(`xpath=self::*[@title="${text}"]`) })
  // Hidden by the page's own tab: no pin; shown again: the pin is back on it.
  let page = await showPage(
    win,
    '<!doctype html><h1>t</h1><button id="b" onclick="c.hidden = !c.hidden">Props</button><div id="c"><p id="t">red dress</p></div>',
    'tabs',
  )
  await noteOn(page, '#t', 'tabbed')
  await expect(pin('tabbed')).toBeVisible()
  await page.locator('#b').click()
  await expect(pin('tabbed')).toHaveCount(0)
  await page.locator('#b').click()
  await expect(pin('tabbed')).toBeVisible()
  // Scrolled under the page's header: no pin on the header.
  page = await showPage(
    win,
    '<!doctype html><body style="margin:0"><header style="height:220px"><h1>head</h1></header><main id="m" style="height:400px;overflow:auto"><p id="t" style="margin:0">Shot 1</p><div style="height:2000px"></div></main></body>',
    'clip',
  )
  await noteOn(page, '#t', 'clipped')
  await expect(pin('clipped')).toBeVisible()
  await page.evaluate(() => void (document.getElementById('m')!.scrollTop = 150))
  await expect(pin('clipped')).toHaveCount(0)
  // The page made again with a shot on top: the pin stays on the shot it quotes.
  const list = (items: string[]): string => `<!doctype html><h1>shots</h1><ul>${items.map((s) => `<li>${s}</li>`).join('')}</ul>`
  page = await showPage(win, list(['Shot 1', 'Shot 2', 'Shot 3']), 'shots')
  await noteOn(page, 'li:nth-child(3)', 'third')
  page = await showPage(win, list(['Shot 0', 'Shot 1', 'Shot 2', 'Shot 3']), 'shots')
  const third = (await page.locator('li:nth-child(4)').boundingBox())!
  await expect.poll(async () => Math.abs((await pin('third').boundingBox())!.y - third.y) < third.height).toBe(true)
  await app.close()
})
