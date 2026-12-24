import { expect, test } from '@playwright/test'
import { readingSample } from '../src/shared/samples/reading.js'
import { launch, seededProject } from './launch.js'

test('every shot on the timeline shows the pictures it begins and ends on', async () => {
  const { win } = await launch({ project: seededProject() })
  const { shots } = readingSample().cut
  const ends = win.getByTestId('shot-ends')
  await expect(ends).toHaveCount(shots.length)
  for (let i = 0; i < shots.length; i++) await expect(ends.nth(i).locator('img')).toHaveCount(2)
  const pictures = await ends.locator('img').evaluateAll((all) => all.map((img) => (img as HTMLImageElement).src))
  // One shot ends on another picture than the next begins on.
  expect(new Set(pictures.slice(1, 3)).size).toBe(2)
  await win.screenshot({ path: test.info().outputPath('timeline.png') })
})
