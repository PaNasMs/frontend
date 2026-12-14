import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as Tabs from '@radix-ui/react-tabs'
import { useRouteTab } from './navigation'
import * as Dialog from '@radix-ui/react-dialog'
import { mdiGoogle, mdiGithub, mdiDropbox, mdiMicrosoftOnedrive, mdiLinkVariantOff } from '@mdi/js'
import { request, APIError } from '../api/client'
import type { components } from '../api/schema'
import { Button, DraftConflict, Icon, Notice, DialogContent, WaitingSurface, Disclosure } from '../shared/ui'
import { useDraft } from '../shared/interaction'
import { tr } from '../i18n'
import { notify } from './notifications'
import { ExternalGrants } from './external-grants'

type Provider = 'google' | 'github' | 'dropbox' | 'onedrive'
const providers: Provider[] = ['google', 'github', 'dropbox', 'onedrive']
const providerNames = { google: 'Google', github: 'GitHub', dropbox: 'Dropbox', onedrive: 'OneDrive' }
const providerIcons = {
  google: mdiGoogle,
  github: mdiGithub,
  dropbox: mdiDropbox,
  onedrive: mdiMicrosoftOnedrive,
}
type ProviderSettings = components['schemas']['ExternalProviderSettings']
type Connection = components['schemas']['ExternalConnection']
const errorText = (error: unknown) => tr(error instanceof Error ? error.message : 'external.unavailable')

export function ExternalSettings() {
  const [tab, setTab] = useRouteTab('/settings/connections', providers, 'google')
  return (
    <div className="general-settings">
      <div>
        <div className="page-heading">
          <h2>{tr('external.title')}</h2>
        </div>
        <p className="muted">{tr('external.settingsHelp')}</p>
      </div>
      <div className="settings-stack">
        {providers.map((provider) => (
          <Disclosure
            key={provider}
            title={providerNames[provider]}
            open={tab === provider}
            onOpenChange={(open) => open && setTab(provider)}
          >
            <ProviderSettingsForm provider={provider} />
          </Disclosure>
        ))}
      </div>
    </div>
  )
}
function ProviderSettingsForm({ provider }: { provider: Provider }) {
  const q = useQueryClient()
  const data = useQuery({
    queryKey: ['external-settings', provider],
    queryFn: () => request<ProviderSettings>(`external/settings/${provider}`),
  })
  const form = useDraft(
    {
      clientId: data.data?.clientId ?? '',
      enabled: data.data?.enabled ?? false,
      clientSecret: '',
    },
    'provider:' + provider,
  )
  const { draft, setDraft } = form
  const unavailable = !data.data || data.isError
  const save = useMutation({
    mutationFn: () =>
      request<ProviderSettings>(`external/settings/${provider}`, 'PUT', {
        clientId: draft.clientId.trim(),
        clientSecret: draft.clientSecret,
        enabled: draft.enabled,
      }),
    onMutate: () => q.getQueryData<ProviderSettings>(['external-settings', provider]),
    onSuccess: (value, _variables, observed) => {
      if (q.getQueryData(['external-settings', provider]) === observed) {
        form.reset({ clientId: value.clientId, enabled: value.enabled, clientSecret: '' })
        q.setQueryData(['external-settings', provider], value)
      }
      void q.invalidateQueries({ queryKey: ['external-providers'] })
      notify(tr('external.saved'))
    },
  })
  return (
    <WaitingSurface
      busy={save.isPending || data.isPending}
      className="general-settings external-provider-settings"
    >
      <section className="surface">
        <h3 className="external-provider-heading">
          <Icon path={providerIcons[provider]} /> {providerNames[provider]}
        </h3>
        {data.error && (
          <Notice error>
            {errorText(data.error)}{' '}
            <Button
              type="button"
              disabled={data.isFetching || save.isPending}
              onClick={() => void data.refetch()}
            >
              {tr('retry_9e506acb')}
            </Button>
          </Notice>
        )}
        {save.error && <Notice error>{errorText(save.error)}</Notice>}
        {form.conflict && (
          <DraftConflict
            disabled={unavailable || save.isPending}
            onReload={() => {
              form.reset()
              save.reset()
            }}
          />
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (!unavailable && !save.isPending && !form.conflict && form.dirty) save.mutate()
          }}
          className="external-settings-form"
        >
          <fieldset disabled={!data.data || save.isPending} className="delivery-fields">
            <label className="field">
              {tr('external.clientId')}
              <input
                value={draft.clientId}
                onChange={(e) => setDraft({ ...draft, clientId: e.target.value })}
                autoComplete="off"
                required
                maxLength={256}
              />
            </label>
            <label className="field">
              {tr('external.clientSecret')}
              <input
                type="password"
                value={draft.clientSecret}
                onChange={(e) => setDraft({ ...draft, clientSecret: e.target.value })}
                autoComplete="new-password"
                required={!data.data?.secretConfigured || draft.clientId !== data.data.clientId}
                placeholder={
                  data.data?.secretConfigured && draft.clientId === data.data.clientId ? '••••••••' : ''
                }
                title={data.data?.secretConfigured ? tr('external.keepSecret') : undefined}
                maxLength={4096}
              />
            </label>
            <label className="field">
              {tr('external.redirect')}
              <input readOnly value={data.data?.redirectUri ?? ''} onFocus={(e) => e.target.select()} />
            </label>
            <p className="muted small">
              {tr(`external.setup.${provider}`)}{' '}
              <a
                href={
                  provider === 'onedrive'
                    ? 'https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app'
                    : `https://panasms.github.io/docs/setup/${provider}/`
                }
                target="_blank"
                rel="noopener noreferrer"
              >
                {tr('external.setupGuide')}
              </a>
              {' · '}
              <a
                href={
                  {
                    google: 'https://console.cloud.google.com/auth/clients',
                    github: 'https://github.com/settings/developers',
                    onedrive:
                      'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade',
                    dropbox: 'https://www.dropbox.com/developers/apps',
                  }[provider]
                }
                target="_blank"
                rel="noopener noreferrer"
              >
                {providerNames[provider]}
              </a>
            </p>
            <label className="external-toggle">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
              />
              {tr(
                provider === 'dropbox' || provider === 'onedrive'
                  ? 'external.enableLink'
                  : 'external.enableProvider',
                {
                  provider: providerNames[provider],
                },
              )}
            </label>
            <p className="muted small">{tr(`external.scope.${provider}`)}</p>
            <div className="actions">
              <Button
                className="primary"
                disabled={save.isPending || unavailable || form.conflict || !form.dirty}
              >
                {tr('apply_768af677')}
              </Button>
            </div>
          </fieldset>
        </form>
      </section>
    </WaitingSurface>
  )
}

export type GrantRequest = {
  connectionId: string
  consumer: string
  capability:
    | 'google-drive'
    | 'google-drive-readonly'
    | 'dropbox-files'
    | 'onedrive-files'
    | 'github-repositories'
}
export function GoogleConnect(props: {
  link?: boolean
  grant?: GrantRequest
  onComplete?: (grantId?: string) => void
}) {
  return <ProviderConnect {...props} providerId="google" />
}
export function ProviderConnect({
  providerId,
  link = false,
  grant,
  onComplete,
}: {
  providerId: Provider
  link?: boolean
  grant?: GrantRequest
  onComplete?: (grantId?: string) => void
}) {
  link = link || !!grant
  const queryClient = useQueryClient()
  const provider = useQuery({
    queryKey: ['external-providers'],
    queryFn: () => request<Record<Provider, { enabled: boolean; login: boolean }>>('external/providers'),
    retry: false,
  })
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [fileAccess, setFileAccess] = useState(true)
  const [authorizeURL, setAuthorizeURL] = useState('')
  const [error, setError] = useState('')
  const [waiting, setWaiting] = useState(false)
  const start = useMutation({
    mutationFn: () =>
      request<{ url?: string; status?: string; grantId?: string }>(`external/${providerId}/start`, 'POST', {
        purpose: grant ? 'grant' : link ? 'link' : 'login',
        ...grant,
        password: link && !grant ? password : '',
        fileAccess: link && !grant && providerId !== 'github' && fileAccess,
      }),
    onSuccess: (value) => {
      setPassword('')
      setError('')
      if (value.status === 'granted') {
        setOpen(false)
        void queryClient.invalidateQueries({ queryKey: ['external-grants'] })
        onComplete?.(value.grantId)
        return
      }
      if (!value.url) {
        setError(tr('external.unavailable'))
        return
      }
      setAuthorizeURL(value.url)
      setWaiting(true)
      window.open(value.url, '_blank', 'noopener,noreferrer')
    },
    onError: (e) => setError(errorText(e)),
  })
  useEffect(() => {
    if (!open || !waiting) return
    let disposed = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const result = await request<{ status: string; grantId?: string }>(
          `external/${providerId}/poll`,
          'POST',
          {},
        )
        if (disposed) return
        if (result.status === 'linked' || result.status === 'authenticated' || result.status === 'granted') {
          setWaiting(false)
          setOpen(false)
          setAuthorizeURL('')
          if (link) {
            notify(tr(result.status === 'granted' ? 'external.granted' : 'external.linked'))
            void queryClient.invalidateQueries({ queryKey: ['external-grants'] })
            onComplete?.(result.grantId)
          } else window.location.assign('/')
          return
        }
        setError('')
      } catch (e) {
        if (disposed) return
        setError(errorText(e))
        if (!(e instanceof APIError) || ![0, 408, 503].includes(e.status)) {
          setWaiting(false)
          setAuthorizeURL('')
          return
        }
      }
      timer = setTimeout(poll, 4000)
    }
    timer = setTimeout(poll, 3000)
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  }, [open, waiting, link, onComplete, queryClient, providerId])
  function close() {
    setOpen(false)
    setWaiting(false)
    setPassword('')
    setAuthorizeURL('')
    setError('')
    void request(`external/${providerId}/cancel`, 'POST', {}).catch(() => {})
  }
  if (!provider.data?.[providerId]?.enabled || (!link && !provider.data?.[providerId].login)) return null
  return (
    <>
      <Button
        type="button"
        onClick={() => {
          setOpen(true)
          if (!link) start.mutate()
        }}
      >
        <Icon path={providerIcons[providerId]} />
        {tr(
          grant
            ? providerId === 'github'
              ? 'external.allowGitHubRepos'
              : providerId === 'onedrive'
                ? 'external.allowOneDrive'
                : providerId === 'dropbox'
                  ? 'external.allowDropbox'
                  : 'external.allowDrive'
            : link
              ? 'external.linkProvider'
              : 'external.signInProvider',
          {
            provider: providerNames[providerId],
          },
        )}
      </Button>
      <Dialog.Root
        open={open}
        onOpenChange={(value) => {
          if (!value) close()
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <DialogContent
            className="settings-dialog power-dialog"
            busy={start.isPending}
            header={
              <>
                {' '}
                <div className="dialog-heading">
                  <Dialog.Title>
                    {tr(
                      grant
                        ? providerId === 'github'
                          ? 'external.allowGitHubRepos'
                          : providerId === 'onedrive'
                            ? 'external.allowOneDrive'
                            : providerId === 'dropbox'
                              ? 'external.allowDropbox'
                              : 'external.allowDrive'
                        : link
                          ? 'external.linkProvider'
                          : 'external.signInProvider',
                      { provider: providerNames[providerId] },
                    )}
                  </Dialog.Title>
                </div>
                <Dialog.Description>
                  {tr(
                    grant
                      ? providerId === 'github'
                        ? grant.consumer === 'backup'
                          ? 'external.githubBackupReposHelp'
                          : 'external.githubReposHelp'
                        : providerId === 'onedrive'
                          ? 'external.oneDriveFilesHelp'
                          : providerId === 'dropbox'
                            ? 'external.dropboxFilesHelp'
                            : grant.capability === 'google-drive-readonly'
                              ? 'external.driveReadHelp'
                              : 'external.driveHelp'
                      : link
                        ? 'external.linkHelp'
                        : 'external.loginHelp',
                    { consumer: grant?.consumer, provider: providerNames[providerId] },
                  )}
                </Dialog.Description>{' '}
              </>
            }
            footer={
              <div className="actions">
                <Button type="button" onClick={close} data-dialog-cancel>
                  {tr('external.cancel')}
                </Button>
                {!waiting && (
                  <Button
                    type="button"
                    disabled={start.isPending || (link && !grant && !password)}
                    onClick={() => start.mutate()}
                  >
                    {tr('external.continue')}
                  </Button>
                )}
              </div>
            }
            variant="form"
            intent="edit"
          >
            {error && <Notice error>{error}</Notice>}
            {link && !grant && !waiting && (
              <label className="field">
                {tr('external.currentPassword')}
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
            )}
            {link && !grant && providerId !== 'github' && !waiting && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={fileAccess}
                  onChange={(e) => setFileAccess(e.target.checked)}
                />
                {tr('external.fileAccessOnLink')}
              </label>
            )}
            {waiting && (
              <div className="external-oauth-wait">
                <span className="waiting-spinner" aria-hidden="true" />
                <p role="status">{tr('external.waiting', { provider: providerNames[providerId] })}</p>
              </div>
            )}
            {authorizeURL && (
              <a className="button" href={authorizeURL} target="_blank" rel="noopener noreferrer">
                {tr('external.openProvider', { provider: providerNames[providerId] })}
              </a>
            )}
          </DialogContent>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}

export function LinkedAccounts() {
  const q = useQueryClient()
  const data = useQuery({
    queryKey: ['external-connections'],
    queryFn: () => request<Connection[]>('external/connections'),
  })
  const [selected, setSelected] = useState<Connection | null>(null)
  const [password, setPassword] = useState('')
  const remove = useMutation({
    mutationFn: () => request('external/connections', 'DELETE', { id: selected?.id, password }),
    onSuccess: () => {
      q.clear()
      window.location.assign('/')
    },
  })
  return (
    <section className="surface">
      <h2>{tr('external.accounts')}</h2>
      <p className="muted">{tr('external.accountsHelp')}</p>
      {data.error && <Notice error>{errorText(data.error)}</Notice>}
      <div className="external-accounts">
        {data.data?.map((connection) => (
          <div className="external-account" key={connection.id}>
            <Icon path={providerIcons[connection.provider as Provider] ?? mdiLinkVariantOff} />
            <div>
              <strong>{connection.name || connection.email}</strong>
              <span className="muted">
                {providerNames[connection.provider as Provider] ?? connection.provider}
                {connection.email && ` · ${connection.email}`}
              </span>
            </div>
            <Button
              title={tr('external.unlink')}
              onClick={() => {
                setSelected(connection)
                setPassword('')
                remove.reset()
              }}
            >
              <Icon path={mdiLinkVariantOff} />
            </Button>
          </div>
        ))}
      </div>
      {data.data?.length === 0 && <p className="muted">{tr('external.empty')}</p>}
      <div className="actions">
        {providers.map((provider) => (
          <ProviderConnect
            key={provider}
            providerId={provider}
            link
            onComplete={() => {
              void q.invalidateQueries({ queryKey: ['external-connections'] })
            }}
          />
        ))}
      </div>
      <ExternalGrants connections={data.data ?? []} />
      <Dialog.Root
        open={!!selected}
        onOpenChange={(value) => {
          if (!value && !remove.isPending) {
            setSelected(null)
            setPassword('')
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <DialogContent
            className="settings-dialog power-dialog"
            busy={remove.isPending}
            header={
              <>
                {' '}
                <Dialog.Title>{tr('external.unlink')}</Dialog.Title>
                <Dialog.Description>{tr('external.unlinkHelp')}</Dialog.Description>{' '}
              </>
            }
            footer={
              <div className="actions">
                <Button
                  onClick={() => {
                    setSelected(null)
                    setPassword('')
                  }}
                  data-dialog-cancel
                >
                  {tr('external.cancel')}
                </Button>
                <Button disabled={!password || remove.isPending} onClick={() => remove.mutate()}>
                  {tr('external.unlink')}
                </Button>
              </div>
            }
            variant="compact"
            intent="confirm"
            dirty={false}
          >
            <strong>
              {selected &&
                `${providerNames[selected.provider as Provider] ?? selected.provider} · ${selected.email || selected.name}`}
            </strong>
            <label className="field">
              {tr('external.currentPassword')}
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {remove.error && <Notice error>{errorText(remove.error)}</Notice>}
          </DialogContent>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  )
}
