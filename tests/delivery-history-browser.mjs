import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium, expect } from '@playwright/test'

const origin = process.env.NAS_ORIGIN ?? 'http://127.0.0.1:15178'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome',
  args: ['--no-sandbox'],
})

async function check(language, theme, text) {
  const page = await browser.newPage({ viewport: { width: 320, height: 840 } })
  let history = [],
    muted = []
  let attempts = 0,
    pushRequests = 0
  const created = 1780000000
  const deliveryRows = [
    { id: 3, channel: 'push', status: 'failed', error: 'delivery.pushFailed', created },
    { id: 2, channel: 'telegram', status: 'pending', created },
    { id: 1, channel: 'email', status: 'sent', created },
  ]
  await page.routeWebSocket('**/api/v1/**', () => {})
  await page.route('**/api/v1/**', (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const key = url.searchParams.get('view') ?? url.pathname.split('/').pop()
    if (key === 'notification-push') {
      pushRequests++
      return route.fulfill({ status: 409, json: { error: 'delivery.sharedBrowser' } })
    }
    if (key === 'notification-profile' && req.method() === 'PUT') {
      const body = req.postDataJSON()
      assert.deepEqual(body.routes, { info: [], warning: [], error: ['email'], critical: ['telegram'] })
      muted = body.muted ?? []
    }
    if (key === 'notification-retry') {
      assert.equal(req.method(), 'POST')
      assert.deepEqual(req.postDataJSON(), { id: 3 })
      if (++attempts === 1) return route.fulfill({ status: 503, json: { error: 'delivery.unavailable' } })
      history = deliveryRows.map((d) => (d.id === 3 ? { ...d, status: 'pending', error: '' } : d))
      return route.fulfill({ status: 204 })
    }
    const values = {
      session: { username: 'tester', role: 'admin' },
      preferences: { language, theme, taskbar: [], taskbarMobile: [] },
      profile: { groups: [], keys: [], name: 'Tester' },
      modules: { installed: [] },
      notifications: [],
      jobs: [],
      storage: { devices: [], mounts: [], arrays: [] },
      avatar: {},
      wallpaper: {},
      'notification-profile': {
        preferences: {
          muted,
          enabled: true,
          email: '',
          chatId: '',
          routes: { info: [], warning: [], error: ['email'], critical: ['telegram'] },
        },
        publicKey: '',
        devices: [],
        available: { email: true, telegram: true, push: true },
        history,
      },
      'notification-telegram-link': { linked: false, enabled: false, pending: { ready: false } },
    }
    return Object.hasOwn(values, key)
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
  await page.goto(origin + '/profile/notifications')
  await expect(page.getByText(text['delivery.empty'], { exact: true })).toBeVisible()
  const enable = page.getByRole('button', { name: text['delivery.enableBrowser'], exact: true })
  if (await page.evaluate(() => window.isSecureContext)) {
    await page.context().grantPermissions([], { origin })
    await enable.click()
    await expect(page.getByText(text['delivery.pushDenied'], { exact: true })).toBeVisible()
    assert.equal(pushRequests, 0)
  } else {
    await expect(enable).toBeDisabled()
    await expect(page.getByText(text['delivery.https'], { exact: true })).toBeVisible()
  }
  const modules = page.getByRole('checkbox', { name: text['events.modules'], exact: true })
  await expect(modules).toBeChecked()
  await modules.focus()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: text.apply_768af677, exact: true }).click()
  await expect.poll(() => muted).toEqual(['modules'])
  history = deliveryRows
  await page.reload()
  await expect(modules).not.toBeChecked()
  await expect(page.getByRole('checkbox', { name: text['events.storage'], exact: true })).toBeChecked()
  const table = page.locator('table').filter({ hasText: text['delivery.pushFailed'] })
  const rows = table.locator('tbody tr')
  await expect(rows).toHaveCount(3)
  const retry = table.getByRole('button', { name: text['delivery.retry'] })
  for (const width of [320, 390, 1440, 320]) {
    await page.setViewportSize({ width, height: 840 })
    const phone = width < 640
    await expect(rows.first()).toHaveCSS('display', phone ? 'block' : 'table-row')
    await expect(table.locator('thead')).toBeVisible({ visible: !phone })
    if (!phone) {
      await expect(table.getByRole('columnheader')).toHaveCount(4)
      for (const key of ['time', 'channel', 'status', 'retry']) {
        await expect(
          table.getByRole('columnheader', { name: text['delivery.' + key], exact: true }),
        ).toHaveAttribute('scope', 'col')
      }
      continue
    }
    for (const [i, d] of deliveryRows.entries()) {
      const cells = rows.nth(i).locator('td')
      for (const [index, key] of ['time', 'channel', 'status'].entries()) {
        const cell = cells.nth(index)
        const label = text['delivery.' + key]
        await expect(cell).toHaveAttribute('data-label', label)
        if (index > 0) {
          await expect(cell).toContainText(text['delivery.' + d[key]])
          assert.equal(
            await cell.evaluate((el) => getComputedStyle(el, '::before').content),
            JSON.stringify(label),
          )
        }
      }
    }
    await expect(retry).toBeVisible()
    const box = await retry.boundingBox()
    assert(box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width)
    assert.equal(
      await retry.evaluate((el) => getComputedStyle(el, '::after').content),
      JSON.stringify(text['delivery.retry']),
    )
    assert(
      await table.evaluate(
        (el) =>
          el.parentElement.scrollWidth <= el.parentElement.clientWidth &&
          document.documentElement.scrollWidth <= innerWidth,
      ),
    )
  }
  await retry.press('Enter')
  await expect(page.getByText(text['delivery.unavailable'], { exact: true })).toBeVisible()
  await retry.press('Enter')
  await expect(
    page.getByRole('table', { name: text['delivery.history'] }).locator('tbody tr').first(),
  ).toContainText(text['delivery.pending'])
  await expect(page.getByRole('button', { name: text['delivery.retry'] })).toHaveCount(0)
  assert.equal(attempts, 2)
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
