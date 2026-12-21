import { checkedResponse } from './model'

interface WorkspaceTab {
  id: string
  name: string
  closed?: boolean
}

export interface WorkspaceIndex {
  activeId: string | null
  tabs: WorkspaceTab[]
}

export interface WorkspaceVersion {
  index: WorkspaceIndex
  etag: string
}

export function responseRevision(response: Response): string {
  const etag = response.headers.get('ETag')
  if (!etag) throw new Error('El servidor no devolvió la revisión del archivo.')
  return etag
}

export async function readWorkspace(): Promise<WorkspaceVersion> {
  const response = await checkedResponse(await fetch('/api/projects'))
  return { index: await response.json(), etag: responseRevision(response) }
}

export function projectUrl(id: string): string {
  return '/api/projects/' + encodeURIComponent(id)
}

export async function readProject(id: string): Promise<{ raw: string; etag: string }> {
  const response = await checkedResponse(await fetch(projectUrl(id)))
  return { raw: await response.text(), etag: responseRevision(response) }
}

// Preserve entries from other windows and apply only metadata changed in this one.
export function mergeWorkspace(previous: WorkspaceIndex, current: WorkspaceIndex, remote: WorkspaceIndex): WorkspaceIndex {
  const baseline = new Map(previous.tabs.map(tab => [tab.id, tab]))
  const tabs = new Map(remote.tabs.map(tab => [tab.id, tab]))
  for (const tab of current.tabs) {
    const before = baseline.get(tab.id)
    const other = tabs.get(tab.id)
    if (!before) {
      tabs.set(tab.id, tab)
    } else if (other && (before.name !== tab.name || before.closed !== tab.closed)) {
      tabs.set(tab.id, {
        id: tab.id,
        name: before.name !== tab.name ? tab.name : other.name,
        closed: (before.closed !== tab.closed ? tab.closed : other.closed) || undefined,
      })
    }
  }
  return {
    activeId: previous.activeId === current.activeId ? remote.activeId : current.activeId,
    tabs: [...tabs.values()],
  }
}
