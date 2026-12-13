import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import { readFile } from 'node:fs/promises'

const base = process.env.NAS_ORIGIN ?? 'http://127.0.0.1:15191'
const server = process.env.NAS_ORIGIN
  ? undefined
  : await createServer({ server: { host: '127.0.0.1', port: 15191, strictPort: true } })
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
      await page.routeWebSocket('**/api/v1/events', () => {})
      await page.addInitScript(
        ({ language, theme }) => {
          localStorage.setItem('panasms-guest-language', language)
          localStorage.setItem('panasms-guest-theme', theme)
        },
        { language, theme },
      )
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
          history,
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

      await page.goto(base + '/history')
      const chart = page.locator('.history-chart').first()
      const date = new Date(sample).toLocaleString(language)
      const value = (12.5).toLocaleString(language)
      await expect(chart).toContainText(date)
      await chart.locator('svg[tabindex]').press('ArrowRight')
      await expect(chart.locator('.chart-summary[aria-live]')).toContainText(date + ' · ' + value + '%')
      await chart.locator('summary').press('Enter')
      const row = chart.locator('tbody tr').last()
      await expect(row.locator('td')).toHaveText([date, value])
      console.log('PASS', language, theme)
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server?.close()
}
