import { useEffect, useState } from 'react'
import type { Maker } from '../../../shared/edit-version.js'
import type { IntentOperation } from '../../../shared/operations.js'
import type { PhysicsProblem, Waiver } from '../../../shared/physics.js'
import { editTracks, withShotMaker, type SceneBundle } from '../../../shared/scene-file.js'
import type { Workspace, WorkspaceAction } from '../app/workspace.js'
import { bridge, messageOf } from '../bridge.js'
import type { Translate } from '../i18n.js'
import { refusalText, writtenActions } from './actions.js'

interface SceneEdits {
  actionRefused: string | null
  setActionRefused(why: string | null): void
  keepWithReason(p: PhysicsProblem, reason: string): Promise<void>
  editAction(op: IntentOperation): Promise<void>
  setShotMaker(inScene: string, cutId: string, shotId: string, maker: Maker): Promise<void>
  removeReason(waiverId: string): Promise<void>
}

// What the user changes in the open scene by hand: each goes into the project folder first and is shown once it is there.
export function useSceneEdits(
  ws: Workspace,
  sceneId: string | null,
  bundle: SceneBundle | null,
  dispatch: (action: WorkspaceAction) => void,
  t: Translate,
): SceneEdits {
  // Why the last change to an action was not saved, shown in the inspector until the next change.
  const [actionRefused, setActionRefused] = useState<string | null>(null)
  useEffect(() => setActionRefused(null), [sceneId])

  // A project folder keeps the reason on disk first, so the window never shows one that was not saved.
  async function keepWithReason(p: PhysicsProblem, reason: string): Promise<void> {
    if (!sceneId) return
    // The reason names the action the problem lies in, so it moves with that action when an earlier one changes.
    const overlap = (id: string): number => Math.min(bundle!.spans[id]!.endFrame, p.endFrame + 1) - Math.max(bundle!.spans[id]!.startFrame, p.startFrame)
    const opId = bundle
      ? [...writtenActions(bundle).values()]
          .filter((o) => o.entityId === p.entityId && o.id !== undefined && bundle.spans[o.id] && overlap(o.id) > 0)
          .sort((a, b) => overlap(b.id!) - overlap(a.id!))[0]?.id
      : undefined
    const waiver: Waiver = {
      id: crypto.randomUUID(),
      rule: p.rule,
      entityId: p.entityId,
      ...(opId ? { opId } : {}),
      startFrame: p.startFrame,
      endFrame: p.endFrame,
      reason,
    }
    if (ws.project.root) await bridge.addWaiver(ws.project.root, sceneId, waiver)
    dispatch({ type: 'addWaiver', sceneId, waiver })
  }
  // A changed action goes into the project folder first and is shown once it is there; one the reader would refuse
  // is not saved, and the reason is shown.
  async function editAction(op: IntentOperation): Promise<void> {
    const files = ws.scenes.find((s) => s.id === sceneId)?.files
    if (!sceneId || !files) return
    try {
      const file = editTracks(ws.project.format, files.scene, files.prefabs, { set: op })
      if (ws.project.root) await bridge.applyOperation(ws.project.root, sceneId, op)
      setActionRefused(null)
      dispatch({ type: 'setSceneFile', sceneId, file })
    } catch (error) {
      setActionRefused((bundle && refusalText(error, bundle, t, files.scene.editVersions)) ?? messageOf(error))
    }
  }
  // Who makes a shot of the finished film goes into the project folder first, as a changed action does.
  async function setShotMaker(inScene: string, cutId: string, shotId: string, maker: Maker): Promise<void> {
    const files = ws.scenes.find((s) => s.id === inScene)?.files
    if (!files) return
    if (ws.project.root) await bridge.setShotMaker(ws.project.root, inScene, cutId, shotId, maker)
    dispatch({ type: 'setSceneFile', sceneId: inScene, file: withShotMaker(files.scene, cutId, shotId, maker) })
  }
  async function removeReason(waiverId: string): Promise<void> {
    if (!sceneId) return
    if (ws.project.root) await bridge.removeWaiver(ws.project.root, sceneId, waiverId)
    dispatch({ type: 'removeWaiver', sceneId, waiverId })
  }

  return { actionRefused, setActionRefused, keepWithReason, editAction, setShotMaker, removeReason }
}
