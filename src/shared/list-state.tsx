import type { UseQueryResult } from '@tanstack/react-query'
import { locale, tr } from '../i18n'
import { Button, Notice } from './ui'

export function ListState({
  query,
  source,
  problem,
}: {
  query: UseQueryResult
  source: string
  problem?: string
}) {
  if (query.isPending) return <Notice>{tr('lists.loading', { source })}</Notice>
  const reason = query.error?.message || problem
  if (!query.isError && !reason) return null
  return (
    <Notice error>
      {tr('lists.failed', { source })} {reason}{' '}
      {query.isRefetchError &&
        tr('storageRead.stale', { time: new Date(query.dataUpdatedAt).toLocaleString(locale()) })}{' '}
      <Button type="button" disabled={query.isFetching} onClick={() => void query.refetch()}>
        {tr('retry_9e506acb')}
      </Button>
    </Notice>
  )
}

export function NoMatches({ reset }: { reset: () => void }) {
  return (
    <Notice>
      <span>{tr('ui.noMatches')}</span>{' '}
      <Button type="button" onClick={reset}>
        {tr('lists.reset')}
      </Button>
    </Notice>
  )
}
