import type { StateOf } from './clip-states.js'
import { Check, Clock, X } from 'lucide-react'
import { useRef, useState, type JSX } from 'react'
import { sceneBundle } from '../app/media.js'
import type { Checked } from '../app/physics.js'
import { physicsEntries, type PhysicsMark } from '../app/physics-marks.js'
import { versionInUse, type Workspace } from '../app/workspace.js'
import type { Generation } from '../../../shared/workspace/records.js'
import { anchorOf, type Anchor } from '../dialogs/pointed-dialog.js'
import { ProblemList } from '../drawers/ProblemList.js'
import { sceneLabel, type Translate } from '../i18n.js'

interface Props {
  ws: Workspace
  // The scene on show, none while the film, a page or a film document is.
  openId: string | null
  physicsOf(sceneId: string): Checked | undefined
  // How a finished video stands; none when it passed.
  stateOf: StateOf
  t: Translate
  onOpen(sceneId: string): void
  onProblem(mark: PhysicsMark, at: Anchor, sceneId: string): void
}

// The scenes of the film in a row, each with a tick once it has a finished video that passed, a clock
// while that is looked at and a cross when something in it is wrong, and how many problems of its white model are open.
export function SceneTabs({ ws, openId, physicsOf, stateOf, t, onOpen, onProblem }: Props): JSX.Element {
  return (
    <div className="scene-strip" data-testid="scene-strip">
      {ws.scenes.length === 0 && <span className="none">{t('scene.none')}</span>}
      {ws.scenes.map((s, i) => (
        <div key={s.id} className="scene-tab">
          <button data-testid={`scene-${s.id}`} className={`scene-chip${s.id === openId ? ' on' : ''}`} onClick={() => onOpen(s.id)}>
            <Made version={versionInUse(ws, s.id)} id={s.id} stateOf={stateOf} t={t} />
            {sceneLabel(t, i, s.title)}
          </button>
          <ProblemCount ws={ws} sceneId={s.id} checked={physicsOf(s.id)} t={t} onProblem={onProblem} />
        </div>
      ))}
    </div>
  )
}

function Made({ version, id, stateOf, t }: { version: Generation | null | undefined; id: string } & Pick<Props, 'stateOf' | 't'>): JSX.Element | null {
  if (!version) return null
  const state = stateOf(version.videoUrl)
  const Mark = state === 'judging' ? Clock : state === 'wrong' ? X : Check
  return (
    <span title={t(state ? `scene.made.${state}` : 'scene.made')} data-testid={`made-${id}`} data-state={state}>
      <Mark className={`scene-made ${state ?? ''}`} />
    </span>
  )
}

// The number of open problems of a scene; a click lists them, and a click on one goes to it.
function ProblemCount({
  ws,
  sceneId,
  checked,
  t,
  onProblem,
}: { sceneId: string; checked: Checked | undefined } & Pick<Props, 'ws' | 't' | 'onProblem'>): JSX.Element | null {
  const [open, setOpen] = useState(false)
  const count = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const found = checked && 'report' in checked ? physicsEntries(checked.report).filter(({ problem }) => problem && !problem.waiver) : []
  if (found.length === 0) return null
  const words = t('physics.count', { count: found.length })
  return (
    <>
      <button ref={count} className="problem-count" data-testid={`problems-${sceneId}`} title={words} popoverTarget={`problems-menu-${sceneId}`}>
        {found.length}
      </button>
      <div
        ref={menu}
        id={`problems-menu-${sceneId}`}
        popover="auto"
        className="menu problem-menu"
        data-testid={`problems-menu-${sceneId}`}
        onBeforeToggle={(e) => setOpen(e.newState === 'open')}
      >
        <div className="menu-caption">{words}</div>
        {open && (
          <ProblemList
            found={found}
            names={sceneBundle(ws, sceneId)?.names ?? {}}
            whose
            t={t}
            onProblem={(mark) => {
              menu.current?.hidePopover()
              onProblem(mark, anchorOf(count.current!), sceneId)
            }}
          />
        )}
      </div>
    </>
  )
}
