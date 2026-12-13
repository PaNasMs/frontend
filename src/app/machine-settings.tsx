import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { tr, locale } from '../i18n'
import { Button, Notice, DraftConflict, WaitingSurface } from '../shared/ui'
import { ConfirmDialog, useDraft } from '../shared/interaction'
import { waitForJob } from '../shared/job-completion'
import { managed, type Job } from './operations'
import { newID } from './dashboard'
import { notify } from './notifications'
import { request, type Identity } from '../api/client'

type Plan = { fingerprint: string; confirmation: string }
type Change = { action: string; value: string; title: string; description: string; danger: boolean }
function formatClock(now: string, zone: string) {
  try {
    return new Date(now).toLocaleString(locale(), { timeZone: zone })
  } catch {
    return now
  }
}

export function MachineSettings() {
  const session = useQuery({ queryKey: ['session'], queryFn: () => request<Identity>('session') })
  const admin = session.data?.role === 'admin'
  const query = useQuery({
    queryKey: ['machine-settings'],
    queryFn: () => managed('machine-settings'),
    enabled: admin,
  })
  const data = query.data
  const zone = useDraft(data?.zone ?? '', 'system.timezone')
  const clock = useDraft('', 'system.clock')
  const [change, setChange] = useState<Change & Plan>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const blocked = busy || query.isError || query.isFetching
  const [pending] = useState(() => new Map<string, string>())
  async function prepare(next: Change) {
    setError('')
    setBusy(true)
    try {
      const plan = await managed<Plan>('plan', { action: next.action, params: { value: next.value } })
      setChange({ ...next, fingerprint: plan.fingerprint, confirmation: plan.confirmation })
    } catch (e) {
      setError((e as Error).message)
      await query.refetch()
    } finally {
      setBusy(false)
    }
  }
  async function apply() {
    if (!change || blocked) return
    setBusy(true)
    setError('')
    try {
      const { action, value, fingerprint, confirmation } = change
      const params = { value }
      const key = JSON.stringify([action, value])
      const id = pending.get(key) ?? newID()
      pending.set(key, id)
      const job = await managed<{ id: string }>('run', {
        id,
        action,
        params,
        fingerprint,
        confirmation,
      })
      await waitForJob(async () => {
        const current = (await managed<Job[]>('jobs')).find((j) => j.id === job.id)
        if (current && ['succeeded', 'failed', 'interrupted', 'cancelled'].includes(current.status))
          pending.delete(key)
        return current
      })
      if (action === 'system.clock') clock.reset()
      setChange(undefined)
      if ((await query.refetch()).isSuccess) notify(tr('machine.saved'))
    } catch (e) {
      setError((e as Error).message)
      setChange(undefined)
      await query.refetch()
    } finally {
      setBusy(false)
    }
  }
  if (!admin) return null
  if (query.isPending) return <Notice>{tr('loading_b6819e91')}</Notice>
  function control(
    action: string,
    value: string,
    title: string,
    description: string,
    danger = false,
    disabled = false,
  ) {
    return (
      <Button
        type="button"
        disabled={blocked || disabled}
        onClick={() => {
          void prepare({ action: 'system.' + action, value, title, description, danger })
        }}
      >
        {title}
      </Button>
    )
  }
  const cert = data?.certificate
  const ssh = data?.ssh
  return (
    <>
      <ConfirmDialog
        open={!!change}
        title={change?.title ?? ''}
        accept={change?.title ?? tr('apply_768af677')}
        busy={busy}
        disabled={blocked}
        danger={change?.danger}
        onCancel={() => setChange(undefined)}
        onConfirm={() => void apply()}
      >
        <p>{change?.description}</p>
        <p className="mono" style={{ overflowWrap: 'anywhere' }}>
          {change?.confirmation}
        </p>
      </ConfirmDialog>
      <WaitingSurface busy={busy} className="general-settings">
        <section className="surface">
          <div className="page-heading">
            <h2>{tr('machine.title')}</h2>
            <Button type="button" disabled={busy || query.isFetching} onClick={() => void query.refetch()}>
              {tr('refresh_c2f668e5')}
            </Button>
          </div>
          {(error || query.error) && <Notice error>{error || query.error?.message}</Notice>}
          {data && (
            <>
              <p>
                {formatClock(data.now, data.zone)} · {data.zone}
              </p>
              <label className="field">
                {tr('machine.zone')}
                <select value={zone.draft} disabled={blocked} onChange={(e) => zone.setDraft(e.target.value)}>
                  {data.zones.map((z) => (
                    <option key={z}>{z}</option>
                  ))}
                </select>
              </label>
              {zone.conflict && <DraftConflict disabled={blocked} onReload={() => zone.reset()} />}
              {control(
                'timezone',
                zone.draft,
                tr('apply_768af677'),
                data.zone + ' → ' + zone.draft,
                false,
                !zone.dirty || zone.conflict || clock.dirty,
              )}
              <p>
                {tr('machine.ntp')} · {tr(data.synced ? 'machine.synced' : 'machine.unsynced')}
              </p>
              {data.canNtp ? (
                control(
                  'ntp',
                  data.ntp ? 'no' : 'yes',
                  tr(data.ntp ? 'machine.no' : 'machine.yes'),
                  tr('machine.timeWarning'),
                  true,
                  clock.dirty,
                )
              ) : (
                <Notice>{tr('data_unavailable_9d99b9e6')}</Notice>
              )}
              {clock.dirty && (
                <Button type="button" disabled={busy} onClick={() => clock.reset()}>
                  {tr('discard_changes_9aff1e0e')}
                </Button>
              )}
              {!data.ntp && (
                <form onSubmit={(e) => e.preventDefault()}>
                  <label className="field">
                    {tr('machine.clock')} · {data.zone}
                    <input
                      type="datetime-local"
                      value={clock.draft}
                      disabled={blocked}
                      onChange={(e) => clock.setDraft(e.target.value)}
                    />
                  </label>
                  {control(
                    'clock',
                    clock.draft,
                    tr('machine.clock'),
                    clock.draft + ' · ' + data.zone + ' — ' + tr('machine.timeWarning'),
                    true,
                    !clock.draft || zone.dirty,
                  )}
                </form>
              )}
            </>
          )}
        </section>
        {data && (
          <section className="surface">
            <h2>{tr('machine.ssh')}</h2>
            {data.socket ? (
              <Notice>{tr('machine.socket')}</Notice>
            ) : (
              <>
                <p>
                  {ssh === 'active'
                    ? tr('machine.active')
                    : ssh === 'inactive'
                      ? tr('machine.inactive')
                      : ssh === 'failed'
                        ? tr('machine.failed')
                        : tr('data_unavailable_9d99b9e6')}
                </p>
                <div className="actions">
                  {['inactive', 'failed', 'active'].includes(data.ssh) &&
                    control(
                      'ssh',
                      ssh === 'active' ? 'stop' : 'start',
                      tr(ssh === 'active' ? 'machine.stop' : 'machine.start'),
                      ssh === 'active' ? tr('machine.sshWarning') : 'ssh.service',
                      ssh === 'active',
                    )}
                  {['enabled', 'disabled'].includes(data.boot) &&
                    control(
                      'ssh',
                      data.boot === 'enabled' ? 'disable' : 'enable',
                      tr(data.boot === 'enabled' ? 'machine.disable' : 'machine.enable'),
                      'ssh.service',
                      data.boot === 'enabled',
                    )}
                </div>
              </>
            )}
          </section>
        )}
        {cert && (
          <section className="surface">
            <h2>{tr('machine.tls')}</h2>
            <p>{tr('machine.proxy')}</p>
            {!cert.enabled && <p>{tr('machine.http')}</p>}
            {cert.fingerprint ? (
              <>
                <p style={{ overflowWrap: 'anywhere' }}>{cert.subject}</p>
                <p>{tr('machine.expires', { date: new Date(cert.expires).toLocaleString(locale()) })}</p>
                <p className="mono" style={{ overflowWrap: 'anywhere' }}>
                  SHA-256 · {cert.fingerprint}
                </p>
              </>
            ) : (
              cert.enabled && <Notice error>{tr('data_unavailable_9d99b9e6')}</Notice>
            )}
            {cert.renewable &&
              control('renew-certificate', cert.fingerprint, tr('machine.renew'), tr('machine.trust'), true)}
          </section>
        )}
      </WaitingSurface>
    </>
  )
}
