import { RadioOption } from '../shared/radio-option'
import { PasswordConfirmation } from '../shared/field-feedback'
import { themes, type Theme } from '../home/theme'
import { NotificationPreferences } from './notification-settings'
import { LinkedAccounts } from './external-connections'
import * as Tabs from '@radix-ui/react-tabs'
import { useRouteTab } from './navigation'
import { WallpaperSettings } from './wallpaper'
import { useDraft, useUnsavedForm, ConfirmDialog } from '../shared/interaction'
import { UserSessions, UserHistory } from './user-sessions'
import { AvatarSettings } from './user-avatar'
import { WaitingSurface, SectionNav } from '../shared/ui'
import { notify } from './notifications'
import { tr, language, languageNames, languages, type Language } from '../i18n/index'
import { usePreferencesSave } from './preferences-save'
import {
  mdiCheck,
  mdiKeyChange,
  mdiKeyPlus,
  mdiDeleteOutline,
  mdiAccountOutline,
  mdiPaletteOutline,
  mdiShieldAccountOutline,
  mdiLinkVariant,
  mdiHistory,
  mdiBellOutline,
} from '@mdi/js'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { request, type Preferences } from '../api/client'
import type { components } from '../api/schema'
import { Button, Icon, Notice } from '../shared/ui'
type Profile = components['schemas']['Profile']
export function ProfilePage() {
  const [section, setSection] = useRouteTab(
    '/profile',
    ['account', 'appearance', 'security', 'connections', 'notifications', 'activity'],
    'account',
  )
  const [deleteKey, setDeleteKey] = useState<Profile['keys'][number] | null>(null)
  const preferences = useQuery({
    queryKey: ['preferences'],
    queryFn: () => request<Preferences>('preferences'),
  })
  const saveLanguage = usePreferencesSave()
  const langDraft = useDraft(language(preferences.data?.language))
  const { draft: selectedLanguage, setDraft: setSelectedLanguage } = langDraft
  const themeGroup = useRef<HTMLDivElement>(null)
  const themeDraft = useDraft<Theme>(preferences.data?.theme ?? 'dark')
  const saveTheme = usePreferencesSave()

  const q = useQueryClient()
  const data = useQuery({ queryKey: ['profile'], queryFn: () => request<Profile>('profile') })
  const nameDraft = useDraft(data.data?.name ?? '')
  const { draft: name, setDraft: setName } = nameDraft
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [key, setKey] = useState('')
  const keyPasswordField = useRef<HTMLInputElement>(null)
  const [keyPassword, setKeyPassword] = useState('')
  useUnsavedForm(!!next || !!key, () => {
    setCurrent('')
    setNext('')
    setConfirm('')
    setKey('')
    setKeyPassword('')
  })
  const update = useMutation({
    mutationFn: (body: Record<string, string>) => request('profile', 'POST', body),
    onSuccess: (_, body) => {
      if (body.action === 'password') {
        q.clear()
        location.assign('/')
        return
      }
      if (body.action === 'name') nameDraft.reset(body.name)
      if (body.action === 'delete') setDeleteKey(null)
      notify(body.action === 'name' ? tr('name_saved_31b77838') : tr('ssh_keys_updated_88d5e6c8'))
      setKey('')
      setKeyPassword('')
      void q.invalidateQueries({ queryKey: ['profile'] })
      void q.invalidateQueries({ queryKey: ['session'] })
      void q.invalidateQueries({ queryKey: ['users'] })
    },
  })
  return (
    <WaitingSurface busy={update.isPending || saveLanguage.isPending || saveTheme.isPending}>
      <ConfirmDialog
        fallbackFocus={() => keyPasswordField.current}
        open={!!deleteKey}
        title={tr('accounts.deleteSSHKey')}
        accept={`${tr('delete_86ea33ae')} · ${deleteKey?.comment || deleteKey?.type || ''}`}
        danger
        busy={update.isPending}
        onCancel={() => {
          setDeleteKey(null)
          update.reset()
        }}
        onConfirm={() => {
          if (deleteKey) update.mutate({ action: 'delete', id: deleteKey.id, currentPassword: keyPassword })
        }}
      >
        <p>
          <strong>{deleteKey?.comment || deleteKey?.type}</strong>
        </p>
        <p className="mono">{deleteKey?.fingerprint}</p>
        <p>{tr('delete_this_ssh_key_it_will_no_longer_work_for_sig_7c3f298a')}</p>
        {update.error && <Notice error>{update.error.message}</Notice>}
      </ConfirmDialog>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{tr('your_account_0d85c326')}</span>
          <h1>{tr('my_profile_88060502')}</h1>
        </div>
      </div>
      {data.error && <Notice error>{data.error.message}</Notice>}
      {update.error && !deleteKey && <Notice error>{update.error.message}</Notice>}
      <Tabs.Root
        className="section-layout settings-page profile-settings"
        orientation="vertical"
        activationMode="manual"
        value={section}
        onValueChange={setSection}
      >
        <SectionNav
          label={tr('my_profile_88060502')}
          value={section}
          onChange={setSection}
          items={[
            { id: 'account', title: tr('ui.account'), icon: mdiAccountOutline },
            { id: 'appearance', title: tr('ui.appearance'), icon: mdiPaletteOutline },
            { id: 'security', title: tr('ui.security'), icon: mdiShieldAccountOutline },
            { id: 'connections', title: tr('ui.connections'), icon: mdiLinkVariant },
            { id: 'notifications', title: tr('ui.notifications'), icon: mdiBellOutline },
            { id: 'activity', title: tr('ui.activity'), icon: mdiHistory },
          ]}
        />
        <div className="settings-content">
          <Tabs.Content value={section} className="general-settings">
            {section === 'connections' && <LinkedAccounts />}
            {section === 'notifications' && <NotificationPreferences />}
            <section className="surface" hidden={section !== 'appearance'}>
              <h2>{tr('ui.theme')}</h2>
              <div ref={themeGroup} className="theme-picker" role="radiogroup" aria-label={tr('ui.theme')}>
                {themes.map((theme) => (
                  <RadioOption
                    name="profile-theme"
                    value={theme}
                    key={theme}
                    className="theme-tile"
                    preview={theme}
                    checked={themeDraft.draft === theme}
                    onSelect={() => themeDraft.setDraft(theme)}
                  >
                    <span className="theme-preview" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                    {tr(
                      {
                        light: 'ui.light',
                        dark: 'ui.dark',
                        'light-glass': 'ui.lightGlass',
                        'dark-glass': 'ui.darkGlass',
                      }[theme],
                    )}
                  </RadioOption>
                ))}
              </div>
              <div className="actions">
                <Button
                  type="button"
                  disabled={saveTheme.isPending || (!themeDraft.dirty && !saveTheme.error)}
                  onClick={() => {
                    flushSync(() => themeDraft.reset())
                    saveTheme.reset()
                    themeGroup.current?.querySelector<HTMLInputElement>('input:checked')?.focus()
                  }}
                >
                  {tr('cancel_0ec753be')}
                </Button>
                <Button
                  className="primary"
                  disabled={!themeDraft.dirty || saveTheme.isPending}
                  onClick={() =>
                    saveTheme.mutate((p) => ({ ...p, theme: themeDraft.draft }), {
                      onSuccess: () => {
                        themeDraft.reset(themeDraft.draft)
                        notify(tr('ui.saved'))
                      },
                    })
                  }
                >
                  {tr('save_4864057d')}
                </Button>
              </div>
              {saveTheme.error && <Notice error>{saveTheme.error.message}</Notice>}
              <h2>{tr('wallpaper_b59390bb')}</h2>
              <p className="muted">{tr('ui.themeBackground')}</p>
              <WallpaperSettings />
            </section>
            <div className="surface" hidden={section !== 'account'}>
              <AvatarSettings />
            </div>
            <section className="surface" hidden={section !== 'appearance'}>
              <h2>{tr('profile.language')}</h2>
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  saveLanguage.mutate((current) => ({ ...current, language: selectedLanguage }), {
                    onSuccess: () => {
                      flushSync(() => langDraft.reset(selectedLanguage))
                      location.reload()
                    },
                  })
                }}
              >
                <label className="field">
                  {tr('profile.language')}
                  <select
                    value={selectedLanguage}
                    onChange={(event) => setSelectedLanguage(event.target.value as Language)}
                    disabled={!preferences.data || saveLanguage.isPending}
                  >
                    {languages.map((value) => (
                      <option key={value} value={value} lang={value}>
                        {languageNames[value]}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="small muted">{tr('profile.languageHelp')}</p>
                {preferences.error && <Notice error>{preferences.error.message}</Notice>}
                {saveLanguage.error && <Notice error>{saveLanguage.error.message}</Notice>}
                <Button
                  className="primary"
                  type="submit"
                  disabled={
                    !preferences.data ||
                    selectedLanguage === language(preferences.data.language) ||
                    saveLanguage.isPending
                  }
                >
                  {tr('profile.saveLanguage')}
                </Button>
              </form>
            </section>
            <section className="surface" hidden={section !== 'account'}>
              <h2>{tr('personal_details_5b1cf4d4')}</h2>
              {data.data && (
                <dl className="info-list">
                  <dt>{tr('username_e2d97c93')}</dt>
                  <dd>{data.data.username}</dd>
                  <dt>{tr('role_ab51a3ac')}</dt>
                  <dd>{tr(data.data.role === 'admin' ? 'administrator_36d00fd7' : 'user_51aff185')}</dd>
                  <dt>{tr('groups_1cb3d2d6')}</dt>
                  <dd>{data.data.groups.join(', ')}</dd>
                  <dt>{tr('home_folder_f76b7ba1')}</dt>
                  <dd>{data.data.home}</dd>
                </dl>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  update.mutate({ action: 'name', name })
                }}
              >
                <label className="field">
                  {tr('display_name_403372fc')}
                  <input
                    value={name}
                    maxLength={80}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
                  />
                </label>
                <Button
                  className="primary"
                  disabled={!data.data || name === data.data.name || update.isPending}
                >
                  {tr('save_name_b6c0cf28')}
                </Button>
              </form>
            </section>
            <section className="surface phone-actions" hidden={section !== 'security'}>
              <h2>{tr('change_password_da6a620b')}</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (next !== confirm) return
                  update.mutate({ action: 'password', currentPassword: current, newPassword: next })
                }}
              >
                <label className="field">
                  {tr('current_password_6cadf497')}
                  <input
                    type="password"
                    value={current}
                    onChange={(e) => setCurrent(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                </label>
                <label className="field">
                  {tr('new_password_5e611d70')}
                  <input
                    type="password"
                    value={next}
                    onChange={(e) => setNext(e.target.value)}
                    autoComplete="new-password"
                    required
                  />
                </label>
                <PasswordConfirmation password={next} value={confirm} change={setConfirm} />
                <p className="small muted">
                  {tr('this_changes_your_linux_password_you_will_need_to__e2af63b1')}
                </p>
                <Button
                  title={tr('change_password_5e4fa6bd')}
                  aria-label={tr('change_password_5e4fa6bd')}
                  disabled={update.isPending || !current || !next || next !== confirm}
                >
                  <Icon path={mdiKeyChange} />
                </Button>
              </form>
            </section>
            <section className="surface profile-keys phone-actions" hidden={section !== 'security'}>
              <h2>{tr('ssh_keys_95296132')}</h2>
              {data.data?.keys.length === 0 && <p className="muted">{tr('no_keys_added_eba3397b')}</p>}
              {data.data?.keys.map((k) => (
                <article className="key-card" key={k.id}>
                  <div>
                    <strong>{k.comment || k.type}</strong>
                    <div className="mono small">{k.fingerprint}</div>
                  </div>
                  <Button
                    data-phone-label={tr('delete_86ea33ae')}
                    title={`${tr('delete_86ea33ae')} · ${k.comment || k.type}`}
                    aria-label={`${tr('delete_86ea33ae')} · ${k.comment || k.type}`}
                    disabled={!keyPassword || update.isPending}
                    onClick={() => {
                      update.reset()
                      setDeleteKey(k)
                    }}
                  >
                    <Icon path={mdiDeleteOutline} />
                  </Button>
                </article>
              ))}
              <label className="field">
                {tr('current_password_to_change_ssh_keys_b929eaf8')}
                <input
                  type="password"
                  autoComplete="current-password"
                  ref={keyPasswordField}
                  value={keyPassword}
                  onChange={(e) => setKeyPassword(e.target.value)}
                />
              </label>
              <label className="field">
                {tr('new_public_key_d4410860')}
                <textarea
                  rows={3}
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder="ssh-ed25519 AAAA…"
                />
              </label>
              <Button
                title={tr('add_key_e76bd148')}
                aria-label={tr('add_key_e76bd148')}
                disabled={!key.trim() || !keyPassword || update.isPending}
                onClick={() => update.mutate({ action: 'add', key, currentPassword: keyPassword })}
              >
                <Icon path={mdiKeyPlus} />
              </Button>
            </section>
            {data.data && (
              <section className="surface" hidden={section !== 'activity'}>
                <UserSessions user={data.data.username} />
              </section>
            )}
            {data.data && (
              <section className="surface" hidden={section !== 'activity'}>
                <UserHistory user={data.data.username} />
              </section>
            )}
          </Tabs.Content>
        </div>
      </Tabs.Root>
    </WaitingSurface>
  )
}
