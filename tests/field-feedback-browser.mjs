import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import { readFile } from 'node:fs/promises'
const base = 'http://127.0.0.1:15184'
const server = await createServer({ server: { host: '127.0.0.1', port: 15184, strictPort: true } })
await server.listen()
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome',
  args: ['--no-sandbox'],
})
async function check(field, bad, good, action, error) {
  await field.fill(bad)
  await expect(field).not.toHaveAttribute('aria-invalid', 'true')
  await expect(action).toBeDisabled()
  await field.press('Tab')
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(field).toHaveAccessibleDescription(new RegExp(error))
  await field.fill(good)
  await expect(field).not.toHaveAttribute('aria-invalid', 'true')
  await expect(action).toBeEnabled()
}
try {
  for (const language of ['en', 'ru', 'uk']) {
    const t = JSON.parse(
      await readFile(new URL('../src/i18n/locales/' + language + '.json', import.meta.url)),
    )
    for (const theme of ['light', 'dark', 'light-glass', 'dark-glass']) {
      const page = await browser.newPage({
        viewport: { width: theme.includes('dark') ? 320 : 1440, height: 900 },
      })
      page.setDefaultTimeout(7500)
      await page.routeWebSocket('**/api/v1/events', () => {})
      await page.addInitScript(
        ({ language, theme }) => {
          localStorage.setItem('panasms-guest-language', language)
          localStorage.setItem('panasms-guest-theme', theme)
        },
        { language, theme },
      )
      let signedIn = false
      await page.route('**/api/v1/**', (r) => {
        const url = new URL(r.request().url()),
          key = url.searchParams.get('view') ?? url.pathname.split('/').pop()
        if (key === 'login' || (key === 'session' && !signedIn))
          return r.fulfill({ status: key === 'login' ? 409 : 401, json: { error: 'Sign in again' } })
        const values = {
          session: { username: 'tester', role: 'user' },
          preferences: { language, theme, taskbar: [], taskbarMobile: [] },
          profile: { groups: [], keys: [], name: 'Tester' },
          modules: { installed: [] },
          notifications: [],
          jobs: [],
          avatar: {},
          wallpaper: {},
        }
        return Object.hasOwn(values, key)
          ? r.fulfill({ json: values[key] })
          : r.fulfill({ status: 503, json: { error: 'Unavailable' } })
      })
      for (const profile of [false, true]) {
        signedIn = profile
        await page.goto(base + (profile ? '/profile/security' : '/'))
        if (!profile) await page.locator('[autocomplete=username]').fill('tester')
        const current = page.locator('input[autocomplete=current-password]:visible').first()
        await current.fill('fixture-current')
        if (!profile) await current.press('Enter')
        const fields = page.locator('input[autocomplete=new-password]:visible')
        await fields.first().fill('fixture-new')
        const action = page.getByRole('button', {
          name: t[profile ? 'change_password_5e4fa6bd' : 'sign_in_939e95a1'],
          exact: true,
        })
        await check(fields.nth(1), 'fixture-n', 'fixture-new', action, t.passwords_do_not_match_a73dc9b1)
      }
      await page.goto(
        base +
          '/tests/network-drafts.html?wizard&lang=' +
          language +
          '&theme=' +
          theme.split('-')[0] +
          '&surface=' +
          (theme.includes('glass') ? 'glass' : 'solid'),
      )
      await page.getByRole('button', { name: 'Open synthetic access point' }).press('Enter')
      const dlg = page.getByRole('dialog'),
        apply = dlg.getByRole('button', { name: t['network.apply'], exact: true })
      await check(
        dlg.getByLabel('SSID', { exact: true }),
        'я'.repeat(17),
        'я'.repeat(16),
        apply,
        t['wifi.error.4'],
      )
      await check(
        dlg.getByLabel(t['wifi.password'], { exact: true }),
        '1234567',
        '12345678',
        apply,
        t['share.error.24'],
      )
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: t['ui.discard'], exact: true }).press('Enter')
      await page.getByRole('button', { name: t['share.edit'] + ' eth-fixture0', exact: true }).press('Enter')
      const next = dlg.getByRole('button', { name: t['share.next'], exact: true })
      await next.press('Enter')
      await check(
        dlg.getByLabel(t['share.ssid'], { exact: true }),
        'я'.repeat(17),
        'я'.repeat(16),
        next,
        t['wifi.error.4'],
      )
      await check(dlg.locator('.share-password input'), '1234567', '', next, t['share.error.24'])
      console.log('PASS', language, theme)
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server.close()
}
