import { readFile } from 'node:fs/promises'
import { chromium, expect } from '@playwright/test'

const origin = process.env.NAS_ORIGIN ?? 'http://127.0.0.1:15178'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome',
  args: ['--no-sandbox'],
})

async function check(language, theme, text) {
  const page = await browser.newPage({ viewport: { width: 320, height: 840 } })

  let release
  const delay = new Promise((resolve) => {
    release = resolve
  })
  let telegram = null
  let installed = []
  let remote = null
  await page.routeWebSocket('**/api/v1/**', () => {})
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    const key = url.searchParams.get('view') ?? url.pathname.split('/').pop()
    if (key === 'notification-telegram-link') await delay
    const values = {
      session: { username: 'tester', role: 'admin' },
      preferences: { language, theme, taskbar: [], taskbarMobile: [] },
      profile: { groups: [], keys: [], name: 'Tester' },
      modules: { installed },
      notifications: [],
      jobs: [],
      storage: { devices: [], mounts: [], arrays: [] },
      avatar: {},
      wallpaper: {},
      'notification-profile': {
        preferences: {
          enabled: true,
          email: '',
          chatId: '',
          routes: { info: [], warning: [], error: ['email'], critical: ['telegram'] },
        },
        publicKey: '',
        devices: [],
        available: { email: true, telegram: true, push: true },
        history: [],
      },

      'notification-telegram-link': telegram,
      'module-catalog': remote,
    }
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
  const empty = page.locator('.module-empty')
  await page.goto(origin + '/modules')
  await expect(page.locator('.notice.error').first()).toBeVisible()
  await expect(empty).toHaveCount(0)
  remote = { available: [], errors: [{ repository: 'example.test', error: 'Partial read' }] }
  await retry.press('Enter')
  await expect(page.getByText(/Partial read/)).toBeVisible()
  await expect(empty).toHaveCount(0)
  remote = { available: [], errors: [] }
  await retry.click()
  await expect(empty).toBeVisible()
  installed = [{ id: 'sample', title: 'Known item', version: '1.0', enabled: false, requiredBy: [] }]
  remote = null
  await page.reload()
  await expect(page.getByText('Known item', { exact: true })).toBeVisible()
  await expect(retry).toBeVisible()
  await page.goto(origin + '/modules/example')
  await expect(retry).toBeVisible()
  const missing = page.getByText(text.module_is_not_installed_b883bd98, { exact: false })
  await expect(missing).toHaveCount(0)
  remote = { available: [], errors: [] }
  await retry.click()
  await expect(missing).toBeVisible()
  await page.goto(origin + '/profile/notifications')
  await expect(status('delivery.telegramLoading')).toBeVisible()
  for (const key of ['delivery.telegramUnlinked', 'delivery.enableBotFirst'])
    await expect(status(key)).toHaveCount(0)
  release()
  await expect(retry).toBeVisible()
  for (const key of ['delivery.telegramUnlinked', 'delivery.enableBotFirst'])
    await expect(status(key)).toHaveCount(0)
  telegram = { linked: false, enabled: false, pending: { ready: false } }
  await retry.click()
  await expect(status('delivery.telegramUnlinked')).toBeVisible()
  await expect(status('delivery.enableBotFirst')).toBeVisible()
  if (language === 'en' && theme === 'light') {
    telegram = { linked: true, name: 'Linked user', enabled: true, pending: { ready: false } }
    await page.reload()
    await expect(page.getByText('Linked user', { exact: true })).toBeVisible()
    telegram = null
    await expect(retry).toBeVisible({ timeout: 10000 })
    await expect(page.getByText('Linked user', { exact: true })).toBeVisible()
    await expect(
      page.getByRole('button', { name: text['delivery.testTelegram'], exact: true }).last(),
    ).toBeDisabled()
  }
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
