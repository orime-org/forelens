import { expect, test, type Locator } from '@playwright/test'
import { launch } from './launch.js'

const boxOf = async (l: Locator): Promise<{ x: number; y: number; width: number; height: number }> => (await l.boundingBox())!

test('a scene with a finished video is ticked, and nothing lies over the picture while it is watched', async () => {
  const { win } = await launch()
  await expect(win.locator('[data-testid^="made-"]').first()).toBeVisible()
  await win.getByTestId('look-final').click()
  await expect(win.getByTestId('final-video')).toBeVisible()
  const picture = await boxOf(win.getByTestId('viewer'))
  const small = await boxOf(win.getByTestId('pip'))
  expect(small.x + small.width).toBeLessThanOrEqual(picture.x)

  // Beside each other they are as large, and the small one is not needed.
  await win.getByTestId('compare').click()
  await expect(win.getByTestId('pip')).toHaveCount(0)
  const [final, preview] = [await boxOf(win.getByTestId('viewer')), await boxOf(win.getByTestId('viewer-compare'))]
  expect(preview.x).toBeGreaterThanOrEqual(final.x + final.width)
  expect(Math.abs(preview.width - final.width)).toBeLessThan(2)
  await win.getByTestId('compare').click()
  await win.getByTestId('pip').click()
  await expect(win.getByTestId('look-preview')).toHaveClass(/on/)
})
