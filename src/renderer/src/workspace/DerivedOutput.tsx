import type { JSX } from 'react'
import { resolveSegments } from '../../../shared/edit-version.js'
import { timelineRows } from '../../../shared/timeline.js'
import type { Agent } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import { playsEntity } from '../app/crew.js'
import type { Workspace } from '../app/workspace.js'
import { sceneBundle } from '../app/media.js'
import { writtenActions } from './actions.js'
import { blockText } from './block-text.js'

// The parts of an agent's output read straight from the current scene, so they always match the stage and timeline.
export function DerivedOutput({
  ws,
  agent,
  from,
  t,
}: {
  ws: Workspace
  agent: Agent
  from: 'actionTrack' | 'stateTrack' | 'cut' | 'cameraShots' | 'lightCues' | 'sounds'
  t: Translate
}): JSX.Element {
  const scene = ws.scenes.find((s) => s.id === ws.ui.sceneId)
  const bundle = scene ? sceneBundle(ws, scene.id) : null
  if (!scene || !bundle) return <p className="none">{t('output.noScene')}</p>
  const sec = (frame: number): string => (frame / bundle.fps).toFixed(1)
  const lines: string[] = (() => {
    switch (from) {
      case 'actionTrack':
      case 'stateTrack': {
        const row = timelineRows(bundle.scene, bundle.cut).find(
          (r) => r.entityId !== null && playsEntity(agent, r.entityId, scene.files!.scene.entities[r.entityId]!.name),
        )
        if (!row) return []
        const written = writtenActions(bundle)
        return row.blocks.map((b) => `${sec(b.startFrame)}–${sec(b.endFrame)} ${blockText(b, bundle, t, written)}`)
      }
      case 'cut':
      case 'cameraShots': {
        const segments = resolveSegments(bundle.cut, bundle.scene.lengthFrames)
        const mine = from === 'cameraShots' ? segments.filter((s) => s.cameraId === agent.boundEntityId) : segments
        if (from === 'cameraShots' && mine.length === 0) return [t('output.cameraUnused')]
        return mine.map((s) => `${sec(s.startFrame)}–${sec(s.endFrame)} ${s.cameraId}`)
      }
      case 'lightCues':
        return scene.lightCues.map((c) => `${sec(c.startFrame)}–${sec(c.endFrame)} ${c.description}`)
      case 'sounds':
        return bundle.sounds.map((s) => `${sec(s.startFrame)} ${t(`timeline.${s.track}`)} · ${s.text ?? s.file}`)
    }
  })()
  if (lines.length === 0) return <p className="none">{t('output.noneInScene')}</p>
  return (
    <ul>
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  )
}
