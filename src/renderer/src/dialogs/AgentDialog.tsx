import { useMemo, useRef, useState, type JSX } from 'react'
import { AVATAR_COLORS, TEMPLATES, type Agent, type Template } from '../../../shared/workspace/records.js'
import type { Translate } from '../i18n.js'
import { agentProblem, type NewAgent, type Workspace, type WorkspaceAction } from '../app/workspace.js'
import { Dialog } from './Dialog.js'

// The draft with its binding set, or without one; a binding never stays undefined on the draft.
const withBinding = ({ boundEntityId: _old, ...rest }: NewAgent, id: string | undefined): NewAgent => (id ? { ...rest, boundEntityId: id } : rest)

// The emoji typed last, whole: a skin tone, a flag or a family is one character to the user.
const lastEmoji = (value: string): string => [...new Intl.Segmenter().segment(value)].at(-1)?.segment ?? ''

const ENTITY_OF: Partial<Record<Template, 'location' | 'character' | 'prop' | 'camera'>> = { location: 'location', actor: 'character', prop: 'prop', camera: 'camera' }

interface Props {
  ws: Workspace
  dispatch(action: WorkspaceAction): void
  t: Translate
  // null adds an agent.
  agent: Agent | null
  onClose(): void
}

export function AgentDialog({ ws, dispatch, t, agent, onClose }: Props): JSX.Element {
  const editingDirector = agent?.template === 'director'
  const [draft, setDraft] = useState<NewAgent>(() => ({ name: agent?.name ?? '', template: agent?.template ?? 'general', description: agent?.description ?? t('templateDescription.general'), avatar: agent?.avatar ?? { kind: 'color', value: 'green' }, ...(agent?.boundEntityId ? { boundEntityId: agent.boundEntityId } : {}) }))
  const picker = useRef<HTMLInputElement>(null)
  // Things an entity agent can be bound to, from every scene: locations, people, props and cameras.
  const options = useMemo(() => {
    const kind = ENTITY_OF[draft.template]
    if (!kind) return []
    const seen = new Map<string, string>()
    for (const s of ws.scenes) {
      if (kind === 'location' && s.set) seen.set(s.set.id, s.set.name)
      if (!s.files) continue
      if (kind === 'camera') for (const c of s.files.scene.cameras) seen.set(c.id, c.id)
      for (const [id, e] of Object.entries(s.files.scene.entities)) if (s.files.prefabs[e.prefab]?.kind === kind) seen.set(id, e.name)
    }
    return [...seen]
  }, [draft.template, ws.scenes, ws.agents])
  const problem = agentProblem(ws, draft, agent?.id ?? null)
  const takenBy = (id: string): Agent | undefined => (agentProblem(ws, { ...draft, boundEntityId: id }, agent?.id ?? null) === 'agent.entityTaken' ? ws.agents.find((a) => a.boundEntityId === id) : undefined)
  const save = (): void => {
    if (problem) return
    dispatch(agent ? { type: 'editAgent', agentId: agent.id, agent: draft } : { type: 'addAgent', agent: draft })
    onClose()
  }
  const templates = editingDirector ? (['director'] as const) : TEMPLATES.filter((k) => k !== 'director')
  return (
    <Dialog
      title={agent ? t('agent.editTitle') : t('agent.addTitle')}
      testId="agent-dialog"
      onClose={onClose}
      footer={
        <>
          {agent && !editingDirector && (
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
      <label className="field">
        <h3>{t('agent.name')}</h3>
        <input data-testid="agent-name" value={draft.name} placeholder={t('agent.namePlaceholder')} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      </label>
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
                onClick={() => setDraft(withBinding({ ...draft, template: k, description: t(`templateDescription.${k}`) }, ENTITY_OF[k] ? draft.boundEntityId : undefined))}
              >
                <b>{t(`template.${k}`)}</b>
                <span className="hint">{t(`templateSummary.${k}`)}</span>
              </button>
            )
          })}
        </div>
      </section>
      {ENTITY_OF[draft.template] && (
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
      <section className="field">
        <h3>{t('agent.avatar')}</h3>
        <div className="swatches">
          {AVATAR_COLORS.map((c) => (
            <button key={c} className={`swatch avatar-${c}${draft.avatar.kind === 'color' && draft.avatar.value === c ? ' on' : ''}`} aria-label={c} onClick={() => setDraft({ ...draft, avatar: { kind: 'color', value: c } })} />
          ))}
          <input className="emoji-input" data-testid="emoji-input" placeholder="🙂" value={draft.avatar.kind === 'emoji' ? draft.avatar.value : ''} onChange={(e) => setDraft({ ...draft, avatar: e.target.value ? { kind: 'emoji', value: lastEmoji(e.target.value), color: draft.avatar.kind === 'color' ? draft.avatar.value : 'blue' } : { kind: 'color', value: 'blue' } })} />
          <button onClick={() => picker.current?.click()}>{t('agent.avatarImage')}</button>
          <input ref={picker} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && setDraft({ ...draft, avatar: { kind: 'image', url: URL.createObjectURL(e.target.files[0]) } })} />
        </div>
      </section>
      {problem && <p className="status status-error">{t(problem)}</p>}
    </Dialog>
  )
}
