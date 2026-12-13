import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import { readFile } from 'node:fs/promises'

const base = process.env.NAS_ORIGIN ?? 'http://127.0.0.1:15192'
const server = process.env.NAS_ORIGIN
  ? undefined
  : await createServer({ server: { host: '127.0.0.1', port: 15192, strictPort: true } })
await server?.listen()
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome',
  args: ['--no-sandbox'],
})
try {
  for (const language of ['en', 'ru', 'uk']) {
    const text = JSON.parse(
      await readFile(new URL('../src/i18n/locales/' + language + '.json', import.meta.url)),
    )
    const themes = ['light', 'dark', 'light-glass', 'dark-glass']
    for (const theme of themes) {
      const page = await browser.newPage({
        locale: 'en-US',
        viewport: { width: theme.includes('glass') ? 320 : 1280, height: 800 },
      })
      page.setDefaultTimeout(7500)
      await page.addInitScript(() => {
        const Native = window.WebSocket
        window.WebSocket = class {
          constructor(url) {
            if (!String(url).endsWith('/api/v1/events')) return new Native(url)
            window.eventsFixture = this
            if (!window.allowConnection) setTimeout(() => this.close(), 10)
            else setTimeout(() => this.onopen?.(), 10)
          }
          close() {
            if (this.closed) return
            this.closed = true
            this.onclose?.({ code: 1006 })
          }
        }
      })
      await page.addInitScript(
        ({ language, theme }) => {
          localStorage.setItem('panasms-guest-language', language)
          localStorage.setItem('panasms-guest-theme', theme)
        },
        { language, theme },
      )
      let mode = 'fail'
      const sample = 1780000000000
      const history = [sample - 60000, sample].map((observedAt) => ({
        observedAt: new Date(observedAt).toISOString(),
        cpu: 12.5,
        memoryUsed: 1,
        memoryTotal: 2,
      }))
      await page.route('**/api/v1/**', (r) => {
        const url = new URL(r.request().url()),
          key = url.searchParams.get('view') ?? url.pathname.split('/').pop()
        const values = {
          history: mode === 'short' ? history.slice(0, 1) : history,
          metrics: { ...history[1], systemTotal: 10, systemAvailable: 5, uptime: 10, network: {}, disks: {} },
          storage: { devices: [], mounts: [], arrays: [] },
          session: { username: 'tester', role: 'user' },
          preferences: { language, theme, taskbar: [], taskbarMobile: [] },
          profile: { groups: [], keys: [], name: 'Tester' },
          modules: { installed: [] },
          notifications: [],
          jobs: [],
          avatar: {},
          wallpaper: {},
        }
        if (mode === 'fail' && ['history', 'metrics'].includes(key))
          return r.fulfill({ status: 503, json: { error: 'Unavailable' } })
        return Object.hasOwn(values, key)
          ? r.fulfill({ json: values[key] })
          : r.fulfill({ status: 503, json: { error: 'Unavailable' } })
      })

      await page.goto(base + '/history')

      const collecting = text.collecting_history_one_sample_per_minute_retained__7165e41c
      const lost = text.connection_lost_displayed_data_may_be_out_of_date__ad507a22
      const retry = page.getByRole('button', { name: text.retry_9e506acb, exact: true })
      await expect(page.getByText('Unavailable', { exact: false }).first()).toBeVisible()
      await expect(page.getByText(collecting)).toHaveCount(0)
      await expect(page.getByText(lost, { exact: false })).toBeVisible()
      mode = 'short'
      await retry.press('Enter')
      await expect(page.getByText(collecting)).toBeVisible()
      mode = 'ready'
      await page.evaluate(() => (window.allowConnection = true))
      await expect(page.locator('.history-chart').first()).toBeVisible({ timeout: 18000 })
      await expect(page.getByText(lost, { exact: false })).toHaveCount(0)
      mode = 'fail'
      await page.goto(base + '/')
      await expect(retry).toBeVisible()
      await expect(page.locator('.coordinate-grid')).not.toContainText(text.loading_b6819e91)
      mode = 'ready'
      await page.evaluate(() => (window.allowConnection = true))
      await expect(retry).toHaveCount(0, { timeout: 18000 })
      await expect(page.getByText(lost, { exact: false })).toHaveCount(0)
      const date = new Date(sample).toLocaleString(language)
      await page.evaluate(() => {
        window.allowConnection = false
        window.eventsFixture.close()
      })
      await expect(page.getByText(lost, { exact: false })).toBeVisible()
      await expect(page.getByText(date, { exact: false }).first()).toBeVisible()
      await page.evaluate(() => (window.allowConnection = true))
      await expect(page.getByText(lost, { exact: false })).toHaveCount(0, { timeout: 18000 })
      console.log('PASS', language, theme)
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server?.close()
}
