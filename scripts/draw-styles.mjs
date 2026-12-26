// Draws the example picture of each built-in style, the same moment in all of them, with the model the film's pictures
// are made with. Run it again for the styles whose words changed:
//   node --env-file=.env scripts/draw-styles.mjs [style ids; none draws those without a picture]
// It needs ffmpeg and costs one small picture for each style.
import { resolve } from 'node:path'
import { drawAll } from './draw-examples.mjs'
import { FILM_STYLES } from '../src/shared/film-styles.ts'

const MOMENT = 'What is seen, close: a young woman with short black hair in a red coat sits at a small table by a window, both hands round a cup, and looks with a small quiet smile at an orange cat that sits on the table and looks back at her. She is seen from the waist up at the left, her face large and turned three quarters to us, the cat at the right; through the window between them a street with houses and a tree. The style above decides everything else: what the clothes, the room and the street are like, how faces are drawn, the hour, the weather, the light and all colours.'
// Where the moment as it is would go against the style.
const OWN = {
  ...Object.fromEntries(['black-and-white-noir', 'silent-film', 'rubber-hose-cartoon', 'charcoal', 'woodcut'].map((id) => [id, (moment) => moment.replace('red coat', 'dark coat').replace('orange cat', 'striped cat')])),
  'lamp-silhouette': (moment) => moment.replace('red coat', 'long coat').replace('orange cat', 'cat').replace('her face large and turned three quarters to us', 'her face in profile'),
  'giants-in-daylight': (moment) => moment.replace(/an orange cat that sits.*?looks back at her\./, 'an orange cat as big as a house that lies in the street outside and looks in at her; its head alone fills the window.').replace('the cat at the right; through the window between them a street with houses and a tree', 'the window with the cat at the right; behind the cat the roofs of houses, lower than its back'),
}

await drawAll({
  out: resolve(import.meta.dirname, '../src/renderer/src/assets/styles'),
  ids: FILM_STYLES.map((s) => s.id),
  promptOf: (id) => `${FILM_STYLES.find((s) => s.id === id).look}\n\n${OWN[id]?.(MOMENT) ?? MOMENT}\n\nOne single picture, no text, no signature, no frame.`,
  width: 960,
})
