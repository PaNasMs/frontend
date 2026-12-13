import { ListState } from '../shared/list-state'
import { FolderField } from '../shared/folder-picker'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import * as Tabs from '@radix-ui/react-tabs'
import * as Dialog from '@radix-ui/react-dialog'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  mdiShareVariantOutline,
  mdiPlus,
  mdiPencilOutline,
  mdiDeleteOutline,
  mdiShieldKeyOutline,
  mdiRefresh,
  mdiCheck,
  mdiClose,
  mdiFolderNetworkOutline,
  mdiLanConnect,
} from '@mdi/js'
import { tr } from '../i18n'
import { request, type Accounts } from '../api/client'
import { managed, OperationButton } from './operations'
import { Button, Icon, Notice, DialogContent, SectionNav } from '../shared/ui'
import { newID } from './dashboard'
import { registerModule } from './module-registry'
import { smbNotReady } from './sharing-access'

type Share = {
  name: string
  path: string
  smb: boolean
  nfs: boolean
  readers: string[]
  writers: string[]
  clients: string[]
  readOnly: boolean
}
type State = {
  shares: Share[]
  accounts: Record<string, { enabled: boolean; status: string; uid: number }>
  drift: boolean
  recovery: boolean
  smbAvailable: boolean
  services: Record<string, string>
  sessions: {
    sessions?: Record<string, { username: string; remote_machine: string; hostname?: string }>
    tcons?: Record<string, { service: string; machine: string }>
    error?: string
  }
}
const empty: Share = {
  name: '',
  path: '',
  smb: true,
  nfs: false,
  readers: [],
  writers: [],
  clients: [],
  readOnly: false,
}

export function SharingPage() {
  const cache = useQueryClient()
  const [search, setSearch] = useSearchParams()
  const tab = search.get('tab') === 'connections' ? 'connections' : 'folders'
  const [editing, setEditing] = useState<Share | null>(null)
  const data = useQuery({
    queryKey: ['sharing'],
    queryFn: () => managed<State>('sharing'),
    refetchInterval: 10000,
  })
  useEffect(() => {
    const folder = search.get('folder')
    if (!folder || !data.data) return
    setEditing(
      data.data.shares.find((s) => s.path === folder) ?? {
        ...empty,
        path: folder,
        name: folder.split('/').filter(Boolean).at(-1) ?? '',
      },
    )
    setSearch(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.delete('folder')
        return next
      },
      { replace: true },
    )
  }, [search, data.data])
  const users = useQuery({ queryKey: ['users'], queryFn: () => request<Accounts>('users') })
  const legacy = useQuery({
    queryKey: ['nfs'],
    queryFn: () => managed<{ exports: { path: string; clients: string[]; readOnly: boolean }[] }>('nfs'),
  })
  const refresh = () => {
    void cache.invalidateQueries({ queryKey: ['sharing'] })
    void cache.invalidateQueries({ queryKey: ['nfs'] })
  }
  const choices = {
    owner: (users.data?.users ?? [])
      .filter((u) => u.category !== 'service')
      .map((u) => ({ id: u.username, label: u.username })),
    group: (users.data?.groups ?? []).map((g) => ({ id: g.name, label: g.name })),
  }
  return (
    <>
      <div className="page-heading">
        <h1>{tr('shared_folders_5800977d')}</h1>
        <div className="row">
          <Button title={tr('shares.add')} aria-label={tr('shares.add')} onClick={() => setEditing(empty)}>
            <Icon path={mdiPlus} />
          </Button>
          <Button title={tr('refresh_c2f668e5')} onClick={refresh}>
            <Icon path={mdiRefresh} />
          </Button>
        </div>
      </div>
      <Tabs.Root
        className="section-layout sharing-page"
        orientation="vertical"
        value={tab}
        onValueChange={(tab) => setSearch({ tab })}
      >
        <SectionNav
          label={tr('shared_folders_5800977d')}
          value={tab}
          onChange={(tab) => setSearch({ tab })}
          items={[
            { id: 'folders', title: tr('shares.folders'), icon: mdiFolderNetworkOutline },
            { id: 'connections', title: tr('shares.connections'), icon: mdiLanConnect },
          ]}
        />
        <Tabs.Content value={tab}>
          <ListState
            query={data}
            source={tr(tab === 'connections' ? 'lists.smb' : 'shares.folders')}
            problem={tab === 'connections' ? data.data?.sessions.error : undefined}
          />
          {(data.data?.drift || data.data?.recovery) && (
            <Notice error>
              {tr('shares.drift')}
              <OperationButton
                actions={['share.recover']}
                initial={{}}
                fields={[]}
                autoReview
                onDone={refresh}
              />
            </Notice>
          )}
          <div className="sharing-summary muted">
            <p className="sharing-hint">
              {tr(tab === 'folders' ? 'shares.permissionsHint' : 'shares.connectionsHint')}
            </p>
            {data.data && (
              <p className="sharing-services small">
                SMB: {tr('shares.service.' + data.data.services.smbd)} · NFS:{' '}
                {tr('shares.service.' + data.data.services['nfs-kernel-server'])}
              </p>
            )}
          </div>
          {tab === 'folders' && (
            <>
              <div className="sharing-grid">
                {data.data?.shares.map((s) => (
                  <article className="surface sharing-card" key={s.name}>
                    <div className="user-section-heading">
                      <h2>
                        <Icon path={mdiShareVariantOutline} /> {s.name}
                      </h2>
                      <div className="row">
                        <Button
                          title={tr('shares.edit')}
                          aria-label={tr('shares.edit')}
                          onClick={() => setEditing(s)}
                        >
                          <Icon path={mdiPencilOutline} />
                        </Button>
                        <OperationButton
                          label={tr('shares.permissions')}
                          icon={mdiShieldKeyOutline}
                          actions={['folder.permissions']}
                          initial={{ target: s.path }}
                          choices={choices}
                          fields={[
                            { key: 'owner', label: tr('owner_username_6137717d'), type: 'select' },
                            { key: 'group', label: tr('group_ae8ad7b5'), type: 'select' },
                            {
                              key: 'mode',
                              label: tr('unix_folder_permissions_076ccf72'),
                              type: 'select',
                              options: ['0700', '0750', '0770', '0755', '0775', '2770', '2775'],
                              value: '2770',
                            },
                          ]}
                        />
                        <OperationButton
                          label={tr('shares.remove')}
                          icon={mdiDeleteOutline}
                          actions={['share.remove']}
                          initial={{ target: s.name }}
                          fields={[]}
                          autoReview
                          onDone={refresh}
                        />
                      </div>
                    </div>
                    <p className="sharing-path">{s.path}</p>
                    <p className="sharing-protocols">
                      {[s.smb && 'SMB', s.nfs && 'NFS'].filter(Boolean).join(' · ') ||
                        tr('shares.unpublished')}
                    </p>
                    {s.smb && (
                      <p className="small">
                        {tr('shares.readers')}: {s.readers.join(', ') || '—'}
                        <br />
                        {tr('shares.writers')}: {s.writers.join(', ') || '—'}
                      </p>
                    )}
                    {s.nfs && (
                      <p className="small">
                        NFS: {s.clients.join(', ')} ·{' '}
                        {tr(s.readOnly ? 'read_only_c5eb2661' : 'read_and_write_823409cc')}
                      </p>
                    )}
                    <SmbNotReady share={s} state={data.data} accounts={users.data} />
                  </article>
                ))}
              </div>
              {data.data?.shares.length === 0 && <Notice>{tr('no_folders_shared_yet_0db807d5')}</Notice>}
              {legacy.data?.exports.map((s) => (
                <article className="surface sharing-card" key={s.path}>
                  <h2>NFS · {s.path}</h2>
                  <p>{s.clients.join(', ')}</p>
                  <OperationButton
                    actions={['nfs.export', 'nfs.export-remove']}
                    initial={{ target: s.path, clients: s.clients.join(','), readOnly: s.readOnly }}
                    onDone={refresh}
                  />
                </article>
              ))}
            </>
          )}
          {tab === 'connections' && (
            <>
              <div className="sharing-grid">
                {Object.entries(data.data?.sessions.sessions ?? {}).map(([id, s]) => (
                  <article className="surface sharing-card" key={id}>
                    <div className="user-section-heading">
                      <strong>{s.username}</strong>
                      <OperationButton
                        actions={['share.disconnect']}
                        label={tr('shares.disconnect')}
                        icon={mdiClose}
                        initial={{ target: s.username }}
                        fields={[]}
                        autoReview
                        onDone={refresh}
                      />
                    </div>
                    <p>{s.remote_machine || s.hostname}</p>
                  </article>
                ))}
              </div>
              {data.isSuccess &&
                !data.data.sessions.error &&
                !Object.keys(data.data.sessions.sessions ?? {}).length && (
                  <Notice>
                    {tr(
                      data.data.services.smbd === 'active' ? 'shares.noConnections' : 'widget.smbUnavailable',
                    )}
                  </Notice>
                )}
            </>
          )}
        </Tabs.Content>
      </Tabs.Root>
      {editing && (
        <ShareEditor
          original={editing}
          existing={!!data.data?.shares.some((s) => s.name === editing.name && s.path === editing.path)}
          accounts={users.data}
          state={data.data}
          close={() => setEditing(null)}
          done={() => {
            setEditing(null)
            refresh()
          }}
        />
      )}
    </>
  )
}
// Granted people who cannot use the share over SMB yet. Informational: it never blocks saving.
function SmbNotReady({
  share,
  state,
  accounts,
}: {
  share: Pick<Share, 'smb' | 'readers' | 'writers'>
  state?: State
  accounts?: Accounts
}) {
  const names = smbNotReady(share, state?.accounts, accounts)
  return names.length ? <Notice>{tr('shares.smbNotReady', { v0: names.join(', ') })}</Notice> : null
}
function ShareEditor({
  original,
  existing,
  accounts,
  state,
  close,
  done,
}: {
  original: Share
  existing: boolean
  accounts?: Accounts
  state?: State
  close: () => void
  done: () => void
}) {
  const [value, setValue] = useState({ ...original, clients: original.clients.join(',') })
  const [step, setStep] = useState(0)
  const update = (key: string, v: unknown) => setValue((s) => ({ ...s, [key]: v }))
  const params = { ...value, target: existing ? original.name : '' }
  // The server checks the settings before the review step; nothing is applied until Apply.
  const review = useMutation({
    mutationFn: () =>
      managed<{ fingerprint: string; confirmation: string }>('plan', { action: 'share.save', params }),
    onSuccess: () => setStep(2),
  })
  const save = useMutation({
    mutationFn: async () => {
      const p = review.data!
      await managed<{ id: string }>('run', {
        id: newID(),
        action: 'share.save',
        params,
        fingerprint: p.fingerprint,
        confirmation: p.confirmation,
      })
    },
    onSuccess: () => {
      done()
    },
  })
  const entries = [
    ...(accounts?.users ?? [])
      .filter((u) => u.category !== 'service')
      .map((u) => ({ id: u.username, label: u.username })),
    ...(accounts?.groups ?? [])
      .filter(
        (g) =>
          (g.gid >= 1000 && g.gid < 65534) ||
          ['sudo', 'users'].includes(g.name) ||
          [...value.readers, ...value.writers].includes('@' + g.name),
      )
      .map((g) => ({ id: '@' + g.name, label: '@' + g.name })),
  ]
  return (
    <Dialog.Root
      open
      onOpenChange={(o) => {
        if (!o && !save.isPending) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <DialogContent
          className="settings-dialog sharing-dialog"
          dirty={
            JSON.stringify(value) !== JSON.stringify({ ...original, clients: original.clients.join(',') })
          }
          busy={save.isPending || review.isPending}
          message={tr(
            save.isPending
              ? 'applying_changes_and_refreshing_data_2f929fed'
              : 'checking_whether_this_operation_is_available_75110126',
          )}
          header={
            <>
              {' '}
              <div className="dialog-heading">
                <Dialog.Title>{tr(existing ? 'shares.edit' : 'shares.add')}</Dialog.Title>
              </div>
              <Dialog.Description>{tr('shares.step' + step)}</Dialog.Description>{' '}
            </>
          }
          footer={
            <div className="dialog-actions">
              {step > 0 && (
                <Button
                  disabled={save.isPending || review.isPending}
                  onClick={() => {
                    review.reset()
                    save.reset()
                    setStep(step - 1)
                  }}
                >
                  {tr('shares.back')}
                </Button>
              )}
              <Button
                className={step === 2 ? 'primary' : undefined}
                onClick={() => (step === 0 ? setStep(1) : step === 1 ? review.mutate() : save.mutate())}
                disabled={save.isPending || review.isPending || !value.name || !value.path}
              >
                {step === 2 && <Icon path={mdiCheck} />}
                {tr(step === 2 ? 'shares.save' : 'shares.next')}
              </Button>
            </div>
          }
          variant="form"
          intent="edit"
        >
          {step === 0 && (
            <>
              <FolderField
                label={tr('shares.path')}
                value={value.path}
                onChange={(path) =>
                  setValue((s) => ({ ...s, path, name: path.split('/').filter(Boolean).at(-1) ?? '' }))
                }
              />
              {value.name && (
                <p className="small muted">
                  {tr('shares.name')}: <strong>{value.name}</strong>
                </p>
              )}
              <div className="row">
                {(['smb', 'nfs'] as const).map((k) => (
                  <label className="check" key={k}>
                    <input type="checkbox" checked={value[k]} onChange={(e) => update(k, e.target.checked)} />
                    {k.toUpperCase()}
                  </label>
                ))}
              </div>
            </>
          )}
          {step === 1 && (
            <>
              {value.smb && (
                <>
                  <div className="sharing-permissions">
                    {entries.map((o) => (
                      <label key={o.id}>
                        <span>{o.label}</span>
                        <select
                          aria-label={o.label}
                          value={
                            value.writers.includes(o.id)
                              ? 'write'
                              : value.readers.includes(o.id)
                                ? 'read'
                                : 'none'
                          }
                          onChange={(e) =>
                            setValue((s) => ({
                              ...s,
                              readers: [
                                ...s.readers.filter((v) => v !== o.id),
                                ...(e.target.value === 'read' ? [o.id] : []),
                              ],
                              writers: [
                                ...s.writers.filter((v) => v !== o.id),
                                ...(e.target.value === 'write' ? [o.id] : []),
                              ],
                            }))
                          }
                        >
                          <option value="none">{tr('shares.noAccess')}</option>
                          <option value="read">{tr('read_only_c5eb2661')}</option>
                          <option value="write">{tr('read_and_write_823409cc')}</option>
                        </select>
                      </label>
                    ))}
                  </div>
                  <p className="small muted">{tr('shares.permissionsHint')}</p>
                  <SmbNotReady share={value} state={state} accounts={accounts} />
                </>
              )}
              {value.nfs && (
                <>
                  <label className="field">
                    {tr('shares.clients')}
                    <input
                      value={value.clients}
                      onChange={(e) => update('clients', e.target.value)}
                      placeholder="192.168.1.0/24"
                      aria-describedby="share-nfs-access-hint"
                    />
                    <span id="share-nfs-access-hint" className="small muted">
                      {tr('shares.nfsAccessHint')}
                    </span>
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={value.readOnly}
                      onChange={(e) => update('readOnly', e.target.checked)}
                    />
                    {tr('read_only_c5eb2661')}
                  </label>
                  <p className="small muted">{tr('shares.nfsHint')}</p>
                </>
              )}
            </>
          )}
          {step === 2 && (
            <>
              <p className="small muted">{tr('shares.reviewHint')}</p>
              <dl className="operation-context">
                {[
                  [tr('shares.folder'), value.path],
                  [tr('shares.name'), value.name],
                  [
                    tr('shares.protocols'),
                    [value.smb && 'SMB', value.nfs && 'NFS'].filter(Boolean).join(' · ') ||
                      tr('shares.unpublished'),
                  ],
                  ...(value.smb
                    ? [
                        [tr('shares.readers'), [...value.readers].sort().join(', ') || '—'],
                        [tr('shares.writers'), [...value.writers].sort().join(', ') || '—'],
                      ]
                    : []),
                  ...(value.nfs
                    ? [
                        [
                          tr('shares.nfsClients'),
                          value.clients
                            .split(',')
                            .map((client) => client.trim())
                            .filter(Boolean)
                            .join(', '),
                        ],
                        [
                          tr('shares.nfsMode'),
                          tr(value.readOnly ? 'read_only_c5eb2661' : 'read_and_write_823409cc'),
                        ],
                      ]
                    : []),
                ].map(([label, text]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{text}</dd>
                  </div>
                ))}
              </dl>
              <SmbNotReady share={value} state={state} accounts={accounts} />
            </>
          )}
          {review.error && <Notice error>{review.error.message}</Notice>}
          {save.error && <Notice error>{save.error.message}</Notice>}
        </DialogContent>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function SharingConnectionsWidget() {
  const data = useQuery({
    queryKey: ['sharing'],
    queryFn: () => managed<State>('sharing'),
    refetchInterval: 10000,
  })
  const sessions = Object.values(data.data?.sessions.sessions ?? {}).sort((a, b) =>
    a.username.localeCompare(b.username),
  )
  if (data.isPending || data.error || data.data?.sessions.error || data.data?.services.smbd !== 'active')
    return (
      <div className="widget-summary-empty">
        {data.isPending
          ? tr('loading_b6819e91')
          : data.error || data.data?.sessions.error
            ? tr('data_unavailable_9d99b9e6')
            : tr('widget.smbUnavailable')}
      </div>
    )
  if (!sessions.length) return <div className="widget-summary-empty">{tr('shares.noConnections')}</div>
  return (
    <div className="widget-summary-list">
      <strong className="widget-summary-count">
        {tr('widget.smbSessionCount', { count: sessions.length })}
      </strong>
      {sessions.slice(0, 3).map((session, index) => (
        <div className="widget-summary-row" key={`${session.username}:${session.remote_machine}:${index}`}>
          <strong title={session.username}>{session.username}</strong>
          <span title={session.remote_machine || session.hostname}>
            {session.remote_machine || session.hostname || '—'}
          </span>
        </div>
      ))}
      {sessions.length > 3 && (
        <small className="widget-summary-extra">
          {tr('widget.moreItems', { count: sessions.length - 3 })}
        </small>
      )}
    </div>
  )
}

registerModule({
  id: 'sharing',
  title: tr('shared_folders_5800977d'),
  path: '/sharing',
  icon: mdiShareVariantOutline,
  component: SharingPage,
  widgets: {
    sharingConnections: {
      title: tr('widget.sharingConnections'),
      width: 2,
      height: 2,
      module: tr('shared_folders_5800977d'),
      icon: mdiLanConnect,
      component: SharingConnectionsWidget,
      href: '/sharing?tab=connections',
    },
  },
})
