import type { QueryClient } from '@tanstack/react-query'
import type { Job } from './operations'

export function affected(action: string) {
  if (action.startsWith('share.'))
    return action === 'share.account'
      ? ['sharing', 'users', 'account-details', 'account-sessions', 'account-history', 'profile']
      : ['sharing', 'nfs', 'management-storage', 'file-places']
  if (action.startsWith('network.')) return ['network', 'network-access']
  if (action === 'file.git-switch') return ['files', 'files-git']
  if (action === 'file.permissions') return ['files', 'file-places', 'folder-permissions']
  return []
}

export function followJobs(client: QueryClient) {
  const active = new Set(
    client
      .getQueryData<Job[]>(['jobs'])
      ?.filter((j) => j.status === 'queued' || j.status === 'running')
      .map((j) => j.id),
  )
  const accepted = (event: Event) => {
    const { id } = (event as CustomEvent<{ id: string }>).detail
    active.add(id)
    void client.invalidateQueries({ queryKey: ['jobs'] })
  }
  window.addEventListener('panasms:job-accepted', accepted)
  const unsubscribe = client.getQueryCache().subscribe((event) => {
    if (
      event.query.queryKey.length !== 1 ||
      event.query.queryKey[0] !== 'jobs' ||
      event.type !== 'updated' ||
      event.action.type !== 'success'
    )
      return
    const keys = new Set<string>()
    for (const job of event.query.state.data as Job[]) {
      if (job.status === 'queued' || job.status === 'running') active.add(job.id)
      else if (active.delete(job.id)) for (const key of affected(job.action)) keys.add(key)
    }
    for (const key of keys) void client.invalidateQueries({ queryKey: [key] })
  })
  return () => {
    window.removeEventListener('panasms:job-accepted', accepted)
    unsubscribe()
  }
}

export function handOff(id: string, action: string) {
  if (!affected(action).length) return false
  window.dispatchEvent(new CustomEvent('panasms:job-accepted', { detail: { id } }))
  return true
}
