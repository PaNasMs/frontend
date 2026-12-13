import { PhoneIndicators, usePhoneActivity } from './phone-activity'
import { useOngoingCount } from './ongoing-tasks'
import { useFileUploads, uploadActive, type UploadTask } from './file-uploads'
import { useExclusivePopover } from '../shared/interaction'
import { tr } from '../i18n/index'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { mdiBellOutline, mdiFormatListChecks, mdiDeleteSweepOutline } from '@mdi/js'
import { request, type Identity } from '../api/client'
import { Button, Icon, Notice } from '../shared/ui'
import { JobsList, managed, type Job } from './operations'
import { modules } from './module-registry'
import { NotificationsList, type Alert } from './notifications'
function ActivityMenu({
  id,
  title,
  icon,
  clearLabel,
  canClear,
  clear,
  children,
  onOpenChange,
  badge = 0,
}: {
  id: string
  title: string
  icon: string
  clearLabel: string
  canClear: boolean
  clear: () => Promise<unknown>
  children: ReactNode
  onOpenChange?: (open: boolean) => void
  badge?: number
}) {
  const menu = useRef<HTMLDetailsElement>(null)
  useExclusivePopover(menu)
  const query = useQueryClient()
  const [params, setParams] = useSearchParams()
  const mutation = useMutation({
    mutationFn: clear,
    onSuccess: () => query.invalidateQueries({ queryKey: [id] }),
  })
  useEffect(() => {
    if (params.get('panel') === id && menu.current) {
      menu.current.open = true
      const next = new URLSearchParams(params)
      next.delete('panel')
      setParams(next, { replace: true })
    }
  }, [params, setParams, id])
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (
        document.querySelector('[role="dialog"][data-state="open"],[role="alertdialog"][data-state="open"]')
      )
        return
      if (menu.current && !menu.current.contains(e.target as Node)) menu.current.open = false
    }
    const escape = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        (e.target instanceof Element && e.target.closest('[role="dialog"],[role="alertdialog"]'))
      )
        return
      if (e.key === 'Escape' && menu.current?.open) {
        menu.current.open = false
        menu.current.querySelector('summary')?.focus()
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  return (
    <details
      className="activity-menu"
      ref={menu}
      onToggle={(event) => onOpenChange?.(event.currentTarget.open)}
    >
      <summary className="topbar-action" title={title} aria-label={badge > 0 ? `${title} (${badge})` : title}>
        <Icon path={icon} />
        {badge > 0 && (
          <span className="topbar-badge" aria-hidden="true">
            {badge}
          </span>
        )}
      </summary>
      <section className="activity-dropdown" aria-label={title}>
        <div className="activity-heading">
          <h3>{title}</h3>
          <Button
            className="activity-clear"
            title={clearLabel}
            aria-label={clearLabel}
            disabled={!canClear || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            <Icon path={mdiDeleteSweepOutline} />
          </Button>
        </div>
        {mutation.error && <Notice error>{mutation.error.message}</Notice>}
        <div
          className="activity-list"
          onClick={(event) => {
            if (menu.current && event.target instanceof Element && event.target.closest('a[href]'))
              menu.current.open = false
          }}
        >
          {children}
        </div>
      </section>
    </details>
  )
}
export function ActivityMenus({ only }: { only?: 'jobs' | 'notifications' }) {
  return (
    <>
      {only !== 'notifications' && <JobMenu />}
      {only !== 'jobs' && <NotificationMenu />}
    </>
  )
}
function JobMenu() {
  const [open, setOpen] = useState(false)
  const running = useOngoingCount()
  const activity = usePhoneActivity()
  const histories = modules().filter((module) => module.taskHistory)
  const moduleHistory = useQueries({
    queries: (open ? histories : []).map((module) => ({
      queryKey: ['module-task-history', module.id],
      queryFn: module.taskHistory!.status,
      refetchInterval: 2000,
    })),
  })
  const uploads = useFileUploads()
  const q = useQueryClient()
  const session = useQuery({ queryKey: ['session'], queryFn: () => request<Identity>('session') })

  const jobs = useQuery({
    queryKey: ['jobs'],
    queryFn: () => managed<Job[]>('jobs'),
    enabled: !!session.data,
  })
  return (
    <>
      {session.data && (
        <ActivityMenu
          id="jobs"
          onOpenChange={setOpen}
          badge={running}
          title={tr('tasks_2ff08344')}
          icon={mdiFormatListChecks}
          clearLabel={tr('clear_completed_task_history_be777d80')}
          canClear={
            moduleHistory.some((history) => history.data?.canClear) ||
            uploads.some((task) => !uploadActive(task)) ||
            !!jobs.data?.some(
              (j) => ['succeeded', 'failed', 'interrupted', 'cancelled'].includes(j.status) && !j.needsReview,
            )
          }
          clear={async () => {
            const results = await Promise.allSettled([
              managed('clear-history', {}),
              ...histories.map((module) => module.taskHistory!.clear()),
            ])
            q.setQueryData<UploadTask[]>(['file-uploads'], (old) => old?.filter(uploadActive))
            await Promise.all(
              histories.map((module) => q.invalidateQueries({ queryKey: module.taskHistory!.queryKey })),
            )
            await q.invalidateQueries({ queryKey: ['module-task-history'] })
            await q.invalidateQueries({ queryKey: ['jobs'] })
            const failed = results.find((result) => result.status === 'rejected')
            if (failed?.status === 'rejected') throw failed.reason
          }}
        >
          <PhoneIndicators />
          {open && <JobsList hasModuleActivity={activity.length > 0} />}
        </ActivityMenu>
      )}
    </>
  )
}
function NotificationMenu() {
  const alerts = useQuery({ queryKey: ['notifications'], queryFn: () => request<Alert[]>('notifications') })
  return (
    <ActivityMenu
      id="notifications"
      title={tr('notifications_ee3c35f3')}
      icon={mdiBellOutline}
      clearLabel={tr('clear_history_active_warnings_will_remain_03fdf588')}
      canClear={!!alerts.data?.some((a) => !a.active)}
      clear={() => request('notifications', 'DELETE')}
    >
      <NotificationsList />
    </ActivityMenu>
  )
}
