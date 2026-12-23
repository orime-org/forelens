import { describe, expect, it } from 'vitest'
import { scriptFormat, type Script } from '../../../../shared/workspace/records.js'
import { sampleWorkspace } from '../../sample/project.js'
import { splitReply } from '../breakdown.js'
import { workspaceReducer, type Workspace } from '../workspace.js'

const script = (...lines: string[]): Script => ({ sections: [{ sceneId: null, blocks: lines.map((text) => ({ type: 'action', text })) }] })
const reply = (format?: string) => splitReply('ok\n```forelens-breakdown\n' + JSON.stringify({ ...(format ? { format } : {}), scenes: [{ title: 'Office' }] }) + '\n```').breakdown!
const apply = (ws: Workspace, format?: string): Workspace => workspaceReducer(ws, { type: 'applyBreakdown', breakdown: reply(format) })

describe('the script format', () => {
  it('is the mainland one for Chinese and the Hollywood one for other languages until the project settles on one', () => {
    expect(scriptFormat(script('达里奥看着屏幕。'))).toBe('mainland')
    expect(scriptFormat(script('INT. OFFICE - MORNING'))).toBe('hollywood')
    expect(scriptFormat(script('朝のオフィス。'))).toBe('hollywood')
    expect(scriptFormat(script('사무실 事務室'))).toBe('hollywood')
    expect(scriptFormat({ ...script('达里奥看着屏幕。'), format: 'hollywood' })).toBe('hollywood')
  })

  it('stays with the project when the user edits the script or a breakdown names none', () => {
    const set = apply(sampleWorkspace((key) => key), 'hollywood')
    expect(set.script.format).toBe('hollywood')
    const edited = workspaceReducer(set, { type: 'editScript', script: script('达里奥看着屏幕。') })
    expect(edited.script.format).toBe('hollywood')
    expect(apply(edited).script.format).toBe('hollywood')
    expect(apply(edited, 'mainland').script.format).toBe('mainland')
  })

  it('does not cost the breakdown when the name of the format is unknown', () => {
    expect(reply('fountain').scenes).toHaveLength(1)
  })
})
