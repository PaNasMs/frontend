import { readFile } from 'node:fs/promises'
import { chromium, expect } from '@playwright/test'

const origin = process.env.NAS_ORIGIN ?? 'http://127.0.0.1:15178'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome',
  args: ['--no-sandbox'],
})

async function check(language, theme, text) {
  const page = await browser.newPage({
    viewport: { width: theme.includes('glass') ? 1440 : 320, height: 840 },
  })
  let release
  const delay = new Promise((resolve) => {
    release = resolve
  })
  const user = { username: 'alex', name: 'Alex', category: 'local', groups: [], keys: [] }
  const smb = {
    services: { smbd: 'active', 'nfs-kernel-server': 'inactive' },
    shares: [],
    sessions: {},
    accounts: {},
    smbAvailable: true,
  }
  const values = {
    services: { services: [] },
    users: { users: [user], groups: [{ name: 'staff', gid: 100, members: [] }], shells: [] },
    'account-details': user,
    sessions: [{ id: 'one', user: 'alex', kind: 'panel', address: 'fixture.local', created: 1780000000 }],
    'account-sessions': null,
    sharing: smb,
    session: { username: 'tester', role: 'admin' },
    preferences: { language, theme, taskbar: [], taskbarMobile: [] },
    profile: { groups: [], keys: [], name: 'Tester' },
    modules: { installed: [] },
    notifications: [],
    jobs: [],
    storage: { devices: [], mounts: [], arrays: [] },
    avatar: {},
    wallpaper: {},
  }
  await page.routeWebSocket('**/api/v1/**', () => {})
  let waiting = 'services'
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    const key = url.searchParams.get('view') ?? url.pathname.split('/').pop()
    if (key === waiting) await delay
    return values[key]
      ? route.fulfill({ json: values[key] })
      : route.fulfill({ status: 503, json: { error: 'Unavailable' } })
  })
  await page.addInitScript(
    ({ language, theme }) => {
      localStorage.setItem('panasms-guest-language', language)
      localStorage.setItem('panasms-guest-theme', theme)
    },
    { language, theme },
  )

  const status = (key) => page.getByText(text[key], { exact: true })
  const retry = page.getByRole('button', { name: text.retry_9e506acb, exact: true })
  await page.goto(origin + '/system/services', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.section-layout .notice')).toBeVisible()
  release()
  await expect(page.locator('thead')).toHaveCount(0)
  await expect(status('lists.noServices')).toBeVisible()
  values.services = {
    services: [
      {
        unit: 'test.service',
        description: 'Fixture service',
        active: 'active',
        sub: 'running',
        enabled: 'enabled',
      },
    ],
  }
  await page.goto(origin + '/system/services?state=failed&filter=missing&unit=test.service')
  await status('lists.reset').press('Enter')
  await expect(page.locator('tbody')).toContainText('test.service')
  await expect(page).toHaveURL(origin + '/system/services?unit=test.service')
  if (language === 'en' && theme === 'light') {
    values.services = null
    await expect(status('lists.noServices')).toHaveCount(0)
    await expect(retry).toBeVisible({ timeout: 18000 })
    await expect(page.locator('tbody')).toContainText('test.service')
    values.services = { services: [] }
    await retry.click()
    await expect(status('lists.noServices')).toBeVisible()
  }
  waiting = ''
  for (const tab of ['accounts', 'groups']) {
    await page.goto(origin + '/users/' + tab)
    const input = page.getByPlaceholder(text['accounts.filter'])
    await input.fill('nothing')
    await expect(status('ui.noMatches')).toBeVisible()
    await page.reload()
    await expect(input).toHaveValue('nothing')
    await status('lists.reset').press('Enter')
    await expect(input).toHaveValue('')
    await page.goBack()
    await expect(input).toHaveValue('nothing')
  }
  await page.goto(origin + '/users/accounts?user=alex&section=sessions')
  await expect(page.getByText('fixture.local')).toBeVisible()
  await expect(retry).toBeVisible()
  await expect(status('accounts.noSessions')).toHaveCount(0)
  values['account-sessions'] = []
  await retry.click()
  await expect(retry).toHaveCount(0)
  values.sessions = []
  await page.reload()
  await expect(status('accounts.noSessions')).toBeVisible()
  values.sharing = null
  await page.goto(origin + '/sharing?tab=connections')
  await expect(retry).toBeVisible()
  await expect(status('shares.noConnections')).toHaveCount(0)
  values.sharing = { ...smb, sessions: { error: 'Connection source failed' } }
  await retry.click()
  await expect(page.getByText(/Connection source failed/)).toBeVisible()
  await expect(status('shares.noConnections')).toHaveCount(0)
  values.sharing = smb
  await retry.click()
  await expect(status('shares.noConnections')).toBeVisible()
  await page.close()
  console.log('PASS', language, theme)
}
try {
  for (const language of ['en', 'ru', 'uk']) {
    const text = JSON.parse(
      await readFile(new URL('../src/i18n/locales/' + language + '.json', import.meta.url)),
    )
    for (const theme of ['light', 'dark', 'light-glass', 'dark-glass']) await check(language, theme, text)
  }
} finally {
  await browser.close()
}
