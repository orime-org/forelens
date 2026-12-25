import { useEffect, useRef, useState } from 'react'
import type { PhysicsReport } from '../../../shared/physics.js'
import { bridge, messageOf } from '../bridge.js'
import { sceneBundle } from './media.js'
import type { Workspace } from './workspace.js'

export type Checked = { report: PhysicsReport } | { failed: string }

// The physics check of every scene of the project, made again whenever a scene or the world changes. The last answer
// stays until the next one comes.
export function usePhysics(ws: Workspace): (sceneId: string) => Checked | undefined {
  const [checked, setChecked] = useState<Record<string, Checked>>({})
  const asked = useRef<Record<string, unknown[]>>({})
  const { format, id: projectId } = ws.project
  const keyOf = (sceneId: string): string => `${projectId}/${sceneId}`
  useEffect(() => {
    for (const { id, files } of ws.scenes) {
      const key = keyOf(id)
      const question = [files, format]
      if (!files || asked.current[key]?.every((part, i) => part === question[i])) continue
      asked.current[key] = question
      const answer = (result: Checked): void => {
        if (asked.current[key] === question) setChecked((c) => ({ ...c, [key]: result }))
      }
      const { fps, scene, cut, shapes, room, world, waivers } = sceneBundle(ws, id)!
      bridge.checkPhysics({ fps, scene, cut, shapes, room, world, waivers }).then(
        (report) => answer({ report }),
        (error: unknown) => answer({ failed: messageOf(error) }),
      )
    }
  }, [ws.scenes, format, projectId])
  return (sceneId) => checked[keyOf(sceneId)]
}
