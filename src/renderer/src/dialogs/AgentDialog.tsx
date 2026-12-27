import { useMemo, useState, type JSX } from 'react'
import { JoiningSchema, type Agent, type Template } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import { agentProblem } from '../app/crew.js'
import type { NewAgent, Workspace, WorkspaceAction } from '../app/workspace.js'
import { AvatarPicker } from './AvatarPicker.js'
import { Dialog } from './Dialog.js'

// The draft with its binding set, or without one; a binding never stays undefined on the draft.
const withBinding = ({ boundEntityId: _old, ...rest }: NewAgent, id: string | undefined): NewAgent => (id ? { ...rest, boundEntityId: id } : rest)

interface Props {
  ws: Workspace
  dispatch(action: WorkspaceAction): void
  t: Translate
  // null adds an agent.
  agent: Agent | null
  onClose(): void
}

export function AgentDialog({ ws, dispatch, t, agent, onClose }: Props): JSX.Element {
  // The director and filming agent the project started with stay: they cannot be removed or turned into another kind.
  const builtIn = agent !== null && agent.addedBy === 'default'
  const [draft, setDraft] = useState<NewAgent>(() => ({
    name: agent?.name ?? '',
    template: agent?.template ?? 'general',
    description: agent?.description ?? t('templateDescription.general'),
    avatar: agent?.avatar ?? { kind: 'color', value: 'green' },
    ...(agent?.boundEntityId ? { boundEntityId: agent.boundEntityId } : {}),
  }))
  // The characters of the script an actor can play, by name.
  const options = useMemo(() => {
    if (draft.template !== 'actor') return []
    const names = new Set(ws.script.sections.flatMap((sec) => sec.blocks.filter((b) => b.type === 'character').map((b) => b.text.trim())).filter(Boolean))
    for (const a of ws.agents) if (a.template === 'actor' && a.boundEntityId) names.add(a.boundEntityId)
    return [...names].map((n): [string, string] => [n, n])
  }, [draft.template, ws.script, ws.agents])
  const problem = agentProblem(ws, draft, agent?.id ?? null)
  const takenBy = (id: string): Agent | undefined =>
    agentProblem(ws, { ...draft, boundEntityId: id }, agent?.id ?? null) === 'agent.entityTaken' ? ws.agents.find((a) => a.boundEntityId === id) : undefined
  const save = (): void => {
    if (problem) return
    dispatch(agent ? { type: 'editAgent', agentId: agent.id, agent: draft } : { type: 'addAgent', agent: draft })
    onClose()
  }
  const templates: readonly Template[] = builtIn ? [agent.template] : JoiningSchema.options
  return (
    <Dialog
      title={agent ? t('agent.editTitle') : t('agent.addTitle')}
      testId="agent-dialog"
      onClose={onClose}
      footer={
        <>
          {agent && !builtIn && (
            <button
              className="danger"
              data-testid="agent-delete"
              onClick={() => {
                dispatch({ type: 'removeAgent', agentId: agent.id })
                onClose()
              }}
            >
              {t('agent.delete')}
            </button>
          )}
          <span className="sp" />
          <button onClick={onClose}>{t('dialog.cancel')}</button>
          <button className="primary" data-testid="agent-save" disabled={problem !== null} onClick={save}>
            {agent ? t('dialog.save') : t('agent.addButton')}
          </button>
        </>
      }
    >
      <div className="agent-identity">
        <AvatarPicker agent={draft} t={t} onChange={(avatar) => setDraft({ ...draft, avatar })} />
        <label className="field">
          <h3>{t('agent.name')}</h3>
          <input
            data-testid="agent-name"
            value={draft.name}
            placeholder={t('agent.namePlaceholder')}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </label>
      </div>
      {agent && (
        <section className="field">
          <h3>{t('agent.skills')}</h3>
          {agent.skills.length === 0 ? (
            <span className="hint">{t('agent.noSkills')}</span>
          ) : (
            agent.skills.map((k) => (
              <span key={k.name} className="chip">
                {k.name} · {t(`skill.scope.${k.scope}`)}
                <button onClick={() => dispatch({ type: 'removeSkill', agentId: agent.id, name: k.name })}>{t('agent.removeSkill')}</button>
              </span>
            ))
          )}
        </section>
      )}
      <section className="field">
        <h3>{t('agent.template')}</h3>
        <div className="template-grid">
          {templates.map((k) => {
            const taken = agentProblem(ws, withBinding({ ...draft, template: k }, undefined), agent?.id ?? null) === 'agent.templateTaken'
            return (
              <button
                key={k}
                data-testid={`template-${k}`}
                className={`choice-card${draft.template === k ? ' on' : ''}`}
                disabled={taken}
                title={taken ? t('agent.templateTaken') : undefined}
                onClick={() =>
                  setDraft(withBinding({ ...draft, template: k, description: t(`templateDescription.${k}`) }, k === 'actor' ? draft.boundEntityId : undefined))
                }
              >
                <b>{t(`template.${k}`)}</b>
                <span className="hint">{taken ? t('agent.taken') : t(`templateSummary.${k}`)}</span>
              </button>
            )
          })}
        </div>
      </section>
      {draft.template === 'actor' && (
        <label className="field">
          <h3>{t('agent.bind')}</h3>
          <select data-testid="agent-bind" value={draft.boundEntityId ?? ''} onChange={(e) => setDraft(withBinding(draft, e.target.value || undefined))}>
            <option value="">{t('agent.bindNone')}</option>
            {options.map(([id, name]) => (
              <option key={id} value={id} disabled={takenBy(id) !== undefined}>
                {takenBy(id) ? t('agent.boundTo', { name, agent: takenBy(id)!.name }) : name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <h3>{t('agent.description')}</h3>
        <textarea data-testid="agent-description" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
      </label>
      {problem && <p className="status status-error">{t(problem)}</p>}
    </Dialog>
  )
}
