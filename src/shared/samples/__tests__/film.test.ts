import { describe, expect, it } from 'vitest'
import { cutOf, fromSample, toBundle, SceneFileSchema } from '../../scene-file.js'
import { receivingSample, visitorSample, VISITOR_SECOND_CUT } from '../film.js'
import { validateEditVersion } from '../../edit-version.js'

describe('the sample film around the reading scene', () => {
  for (const make of [receivingSample, visitorSample]) {
    it(`${make.name} reads back through the scene file rules`, () => {
      const sample = make()
      const { file, prefabs } = fromSample(sample)
      expect(() => SceneFileSchema.parse(file)).not.toThrow()
      expect(() => toBundle(sample, file, prefabs)).not.toThrow()
      expect(validateEditVersion(sample.cut, sample.scene.lengthFrames)).toEqual([])
    })
  }

  it('gives the visitor scene a second valid edit version on its own cameras', () => {
    const v = visitorSample()
    expect(validateEditVersion(cutOf(v, VISITOR_SECOND_CUT), v.scene.lengthFrames)).toEqual([])
    for (const s of VISITOR_SECOND_CUT.shots) expect(v.cameras.map((c) => c.id)).toContain(s.cameraId)
  })
})
