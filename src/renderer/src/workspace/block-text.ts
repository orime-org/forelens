import type { IntentOperation } from '../../../shared/operations.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import type { TimelineBlock } from '../../../shared/timeline.js'
import type { Translate } from '../i18n.js'
import { actionName, clipName, stateName } from './actions.js'

// What a block on a person's or a prop's row says: a move, turn or step written as a `go` by how its mover moves.
export function blockText(
  b: TimelineBlock,
  bundle: Pick<SceneBundle, 'scene' | 'shapes' | 'names'>,
  t: Translate,
  written: Map<string, IntentOperation>,
): string {
  const names = bundle.names
  const action = b.opId !== undefined ? written.get(b.opId) : undefined
  if ((b.move || b.turn || b.step) && action?.op === 'go') return actionName(action, bundle, t)
  if (b.limb) return t('timeline.reach', { limb: t(`timeline.limb.${b.limb}`), target: names[b.label] ?? b.label })
  if (b.move) return t('timeline.move')
  if (b.turn) return t('timeline.turn')
  if (b.step) return t('action.go')
  if (!b.change) return clipName(stateName(b.label, t), t)
  const { actor, hands } = b.change
  if (!actor) return t('timeline.change.nobody', { state: stateName(b.label, t) })
  const values = { state: stateName(b.label, t), actor: names[actor] ?? actor }
  if (!hands) return t('timeline.change.noHands', values)
  return t('timeline.change', { ...values, hands: hands.length > 1 ? t('timeline.bothHands') : t(`timeline.limb.${hands[0]!}`) })
}
