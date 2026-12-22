import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { mergeWorkspace, projectUrl, responseRevision, type WorkspaceIndex } from '../src/workspace.ts'

describe('workspace helpers', () => {
  it('encodes project URLs safely', () => {
    assert.equal(projectUrl('tab-1'), '/api/projects/tab-1')
    assert.equal(projectUrl('a/b c'), '/api/projects/a%2Fb%20c')
  })

  it('extracts ETag revision or throws when missing', () => {
    assert.equal(responseRevision(new Response('', { headers: { ETag: '"abc"' } })), '"abc"')
    assert.throws(() => responseRevision(new Response('')), /revisión/)
  })

  it('mergeWorkspace preserves remote tabs while applying local additions, renames, and closes', () => {
    const previous: WorkspaceIndex = {
      activeId: 'a',
      tabs: [
        { id: 'a', name: 'Uno' },
        { id: 'b', name: 'Dos' },
      ],
    }
    const current: WorkspaceIndex = {
      activeId: 'c',
      tabs: [
        { id: 'a', name: 'Uno editado' },
        { id: 'b', name: 'Dos', closed: true },
        { id: 'c', name: 'Tres local' },
      ],
    }
    const remote: WorkspaceIndex = {
      activeId: 'd',
      tabs: [
        { id: 'a', name: 'Uno' },
        { id: 'b', name: 'Dos remoto' },
        { id: 'd', name: 'Cuatro remoto' },
      ],
    }
    const merged = mergeWorkspace(previous, current, remote)
    assert.equal(merged.activeId, 'c')
    assert.deepEqual(merged.tabs, [
      { id: 'a', name: 'Uno editado', closed: undefined },
      { id: 'b', name: 'Dos remoto', closed: true },
      { id: 'd', name: 'Cuatro remoto' },
      { id: 'c', name: 'Tres local' },
    ])
  })

  it('mergeWorkspace keeps remote activeId when this window did not change it', () => {
    const previous: WorkspaceIndex = { activeId: 'a', tabs: [{ id: 'a', name: 'Uno' }] }
    const current: WorkspaceIndex = { activeId: 'a', tabs: [{ id: 'a', name: 'Uno' }] }
    const remote: WorkspaceIndex = {
      activeId: 'b',
      tabs: [{ id: 'a', name: 'Uno' }, { id: 'b', name: 'Dos' }],
    }
    const merged = mergeWorkspace(previous, current, remote)
    assert.equal(merged.activeId, 'b')
    assert.equal(merged.tabs.length, 2)
  })
})
