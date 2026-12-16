import type { TimelineBlock } from '../../../shared/timeline.js'
import type { Translate } from '../i18n.js'

// What a block on a person's or a prop's row says.
export function blockText(b: TimelineBlock, names: Record<string, string>, t: Translate): string {
  if (b.limb) return t('timeline.reach', { limb: t(`timeline.limb.${b.limb}`), target: names[b.label] ?? b.label })
  if (b.move) return t('timeline.move')
  if (b.turn) return t('timeline.turn')
  if (b.step) return t('action.go')
  if (!b.change) return b.label
  const { actor, hands } = b.change
  if (!actor) return t('timeline.change.nobody', { state: b.label })
  const values = { state: b.label, actor: names[actor] ?? actor }
  if (!hands) return t('timeline.change.noHands', values)
  return t('timeline.change', { ...values, hands: hands.length > 1 ? t('timeline.bothHands') : t(`timeline.limb.${hands[0]!}`) })
}
