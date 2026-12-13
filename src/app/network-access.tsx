import { useEffect, useId, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Dialog from '@radix-ui/react-dialog'
import { Button, DialogContent, Notice, PasswordInput, WaitingSurface } from '../shared/ui'
import { useDraft } from '../shared/interaction'
import { managed, type Job } from './operations'
import { newID } from './dashboard'
import { useRouteTab } from './navigation'
import { locale, tr } from '../i18n'

type Config = {
  enabled: boolean
  adapter: string
  ssid: string
  password: string
  band: string
  delay: number
  onLoss: boolean
  usb: boolean
}
type Device = {
  name: string
  mac: string
  ap: boolean
  kind: string
  reserved: boolean
  bands: string[]
  addresses: string[]
}
export type Access = {
  config: Config
  devices: Device[]
  state: { phase: string; interface?: string; clients: number; error?: string; usbState: string }
  usb: { available: boolean; port: string; reason: string; reboot: boolean }
}
export const accessQuery = {
  queryKey: ['network-access'],
  queryFn: () => managed<Access>('network-access'),
  refetchInterval: 10000,
}
export function NetworkAccessSettings() {
  const data = useQuery(accessQuery)
  return (
    <>
      {data.error && (
        <Notice error>
          {data.error.message}{' '}
          <Button disabled={data.isFetching} onClick={() => void data.refetch()}>
            {tr('access.retry')}
          </Button>
        </Notice>
      )}
      {data.isPending && <p role="status">{tr('access.loading')}</p>}
      {data.data && data.isError && (
        <p role="status">
          {tr('access.stale', { time: new Date(data.dataUpdatedAt).toLocaleString(locale()) })}
        </p>
      )}
      {data.data && (
        <AccessForm incoming={data.data} unavailable={data.isError} refreshing={data.isFetching} />
      )}
    </>
  )
}
export function AccessForm({
  incoming,
  unavailable = false,
  refreshing = false,
}: {
  incoming: Access
  unavailable?: boolean
  refreshing?: boolean
}) {
  const wifiSupported = incoming.devices.some((d) => d.kind === 'wifi')
  const usbSupported =
    incoming.usb.available || ['controller-busy', 'multiple-controllers'].includes(incoming.usb.reason)
  const { pathname } = useLocation()
  const [subsection] = useRouteTab(
    '/settings/network',
    ['fallback', 'usb'],
    wifiSupported || !usbSupported ? 'fallback' : 'usb',
  )
  const target = useRef<HTMLHeadingElement>(null)
  const supported = subsection === 'usb' ? usbSupported : wifiSupported
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      target.current?.focus({ preventScroll: true })
      target.current?.scrollIntoView({ block: 'center' })
    })
    return () => cancelAnimationFrame(frame)
  }, [pathname, supported])
  const heading = (part: string) => (
    <h2 tabIndex={-1} ref={part === subsection ? target : undefined}>
      {tr('access.' + part)}
    </h2>
  )
  const passwordId = useId()
  const [pending, setPending] = useState<{ id: string; config: Config } | null>(null)
  const jobs = useQuery({
    queryKey: ['jobs'],
    queryFn: () => managed<Job[]>('jobs'),
    enabled: !!pending,
    refetchInterval: 2000,
  })
  const status = jobs.data?.find((job) => job.id === pending?.id)?.status
  useEffect(() => {
    // followJobs refreshes access on completion. Keep the submitted baseline until that read succeeds.
    if (status && status !== 'queued' && status !== 'running' && !refreshing && !unavailable) setPending(null)
  }, [status, refreshing, unavailable])
  const { draft: value, setDraft: setValue, dirty, reset } = useDraft(pending?.config ?? incoming.config)
  const [confirm, setConfirm] = useState<'save' | 'stop' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const q = useQueryClient()
  const update = <K extends keyof Config>(key: K, v: Config[K]) => setValue({ ...value, [key]: v })
  async function apply(kind: 'save' | 'stop') {
    if (unavailable || busy || pending) return
    setBusy(true)
    setError('')
    try {
      const action = 'network.access.' + kind
      const params = kind === 'save' ? value : {}
      const plan = await managed<{ fingerprint: string; confirmation: string }>('plan', { action, params })
      const job = await managed<{ id: string }>('run', {
        id: newID(),
        action,
        params,
        fingerprint: plan.fingerprint,
        confirmation: plan.confirmation,
      })
      if (kind === 'save') {
        setPending({ id: job.id, config: value })
        reset(value)
      }
      setConfirm(null)
      void q.invalidateQueries({ queryKey: ['network-access'] })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  const addressRows = incoming.devices.filter((d) => d.name === incoming.state.interface || d.kind === 'usb')
  const active = ['access-point', 'restored'].includes(incoming.state.phase)
  const adapters = incoming.devices.filter((d) => d.ap && !d.reserved)
  const selected = adapters.find((d) => d.mac === value.adapter)
  const missing = !supported && (
    <section className="disk-settings-section">
      {heading(subsection)}
      <Notice>
        {tr(
          !wifiSupported && !usbSupported
            ? 'access.noFeatures'
            : subsection === 'fallback'
              ? 'access.noAdapter'
              : incoming.usb.reason === 'driver-unavailable'
                ? 'access.usbState.driver-unavailable'
                : 'access.usbState.unsupported',
        )}
      </Notice>
    </section>
  )
  if (!wifiSupported && !usbSupported) return missing
  return (
    <WaitingSurface busy={busy && !confirm}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (unavailable || busy || pending) return
          if (active) setConfirm('save')
          else void apply('save')
        }}
      >
        <div className="settings-stack">
          {missing}
          {wifiSupported && (
            <section className="disk-settings-section">
              {heading('fallback')}
              <p>{tr('access.help')}</p>
              <p role="status">
                {tr('access.state.' + (incoming.state.phase || 'waiting'))}
                {incoming.state.interface ? ' · ' + incoming.state.interface : ''}
                {active
                  ? ' · ' +
                    tr('access.clients') +
                    ': ' +
                    (incoming.state.clients < 0 ? '—' : incoming.state.clients)
                  : ''}
              </p>
              {incoming.state.error && <Notice>{incoming.state.error}</Notice>}
              {!adapters.length && <Notice>{tr('access.noAdapter')}</Notice>}
              <label className="check">
                <input
                  type="checkbox"
                  checked={value.enabled}
                  onChange={(e) => update('enabled', e.target.checked)}
                  disabled={!adapters.length && !value.enabled}
                />
                {tr('access.enabled')}
              </label>
              <div className="user-form-grid">
                <label className="field">
                  {tr('access.adapter')}
                  <select value={value.adapter} onChange={(e) => update('adapter', e.target.value)}>
                    <option value="">{tr('access.auto')}</option>
                    {value.adapter && !selected && (
                      <option value={value.adapter}>
                        {value.adapter} · {tr('access.absent')}
                      </option>
                    )}
                    {adapters.map((d) => (
                      <option key={d.mac} value={d.mac}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  {tr('access.ssid')}
                  <input value={value.ssid} maxLength={32} onChange={(e) => update('ssid', e.target.value)} />
                </label>
                <div className="field">
                  <label htmlFor={passwordId}>{tr('access.password')}</label>
                  <PasswordInput
                    id={passwordId}
                    autoComplete="new-password"
                    value={value.password}
                    required
                    minLength={8}
                    maxLength={63}
                    pattern="[ -~]{8,63}"
                    aria-describedby={passwordId + '-help'}
                    onChange={(e) => update('password', e.target.value)}
                  />
                  <small id={passwordId + '-help'}>{tr('access.error.3')}</small>
                </div>
                <label className="field">
                  {tr('access.band')}
                  <select value={value.band} onChange={(e) => update('band', e.target.value)}>
                    <option value="auto">{tr('access.auto')}</option>
                    {(['bg', 'a'] as const)
                      .filter((b) => !selected || selected.bands.includes(b))
                      .map((b) => (
                        <option value={b} key={b}>
                          {b === 'bg' ? '2.4 GHz' : '5 GHz'}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="field">
                  {tr('access.delay')}
                  <input
                    type="number"
                    min={30}
                    max={900}
                    value={value.delay}
                    onChange={(e) => update('delay', Number(e.target.value))}
                  />
                </label>
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={value.onLoss}
                  onChange={(e) => update('onLoss', e.target.checked)}
                />
                {tr('access.onLoss')}
              </label>
              <p>{tr('access.returnHelp')}</p>
              {active && (
                <Button
                  type="button"
                  disabled={unavailable || busy || !!pending}
                  onClick={() => setConfirm('stop')}
                >
                  {tr('access.stop')}
                </Button>
              )}
            </section>
          )}

          {usbSupported && (
            <section className="disk-settings-section">
              {heading('usb')}
              <p>{tr('access.usbHelp')}</p>
              <p role="status">{tr('access.usbState.' + (incoming.state.usbState || 'disabled'))}</p>
              {incoming.usb.port && (
                <p>
                  {tr('access.port')}: <strong>{incoming.usb.port}</strong>
                </p>
              )}
              {!incoming.usb.available && <Notice>{tr('access.usbState.' + incoming.usb.reason)}</Notice>}
              {value.usb && incoming.usb.reboot && <Notice>{tr('access.reboot')}</Notice>}
              <label className="check">
                <input
                  type="checkbox"
                  checked={value.usb}
                  disabled={!incoming.usb.available && !value.usb}
                  onChange={(e) => update('usb', e.target.checked)}
                />
                {tr('access.usbEnabled')}
              </label>
              <p>{tr('access.power')}</p>
            </section>
          )}
        </div>
        <div className="small muted">
          {addressRows.flatMap((d) =>
            (d.addresses ?? [])
              .filter((a) => !a.includes(':'))
              .map((a) => (
                <p key={d.name + a}>
                  {tr('access.address')} · {d.name}: <strong>{a.split('/')[0]}</strong>
                </p>
              )),
          )}
        </div>
        {!confirm && error && <Notice error>{error}</Notice>}
        <Button className="primary" disabled={!dirty || busy || unavailable || !!pending} type="submit">
          {tr('access.apply')}
        </Button>
      </form>
      <Dialog.Root
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirm(null)
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <DialogContent
            variant="compact"
            intent="confirm"
            busy={busy}
            className="dialog compact-confirm"
            header={
              <>
                <Dialog.Title>{tr(confirm === 'stop' ? 'access.stop' : 'access.apply')}</Dialog.Title>
                <Dialog.Description>{tr('access.confirm')}</Dialog.Description>
              </>
            }
            footer={
              <>
                <Button disabled={busy} onClick={() => setConfirm(null)}>
                  {tr('access.cancel')}
                </Button>
                <Button
                  className="primary"
                  disabled={busy || unavailable}
                  onClick={() => confirm && void apply(confirm)}
                >
                  {tr('access.apply')}
                </Button>
              </>
            }
          >
            {unavailable && <Notice error>{tr('access.refreshRequired')}</Notice>}
            {error && <Notice>{error}</Notice>}
          </DialogContent>
        </Dialog.Portal>
      </Dialog.Root>
    </WaitingSurface>
  )
}
