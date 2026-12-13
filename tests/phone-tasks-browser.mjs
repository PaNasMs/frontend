import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import { readFile } from 'node:fs/promises'
const base = process.env.NAS_ORIGIN ?? 'http://127.0.0.1:15189'
const server = process.env.NAS_ORIGIN
  ? undefined
  : await createServer({ server: { host: '127.0.0.1', port: 15189, strictPort: true } })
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
        viewport: { width: 390, height: 800 },
      })
      page.setDefaultTimeout(7500)
      let terminal
      let containers
      let active = true
      let extra = false
      const installed = ['terminal', 'backup', 'containers', 'file-drop'].map((id) => ({
        id,
        title: id,
        enabled: true,
        version: 'test',
        files: { 'ui/index.css': 'test', 'ui/index.js': 'test' },
      }))
      await page.routeWebSocket('**/api/v1/**', (ws) => {
        if (ws.url().endsWith('/terminal')) terminal = ws
        if (ws.url().endsWith('/containers/events')) containers = ws
      })
      await page.addInitScript(
        ({ language, theme }) => {
          localStorage.setItem('panasms-guest-language', language)
          localStorage.setItem('panasms-guest-theme', theme)
        },
        { language, theme },
      )
      await page.route('**/api/v1/**', (r) => {
        const url = new URL(r.request().url()),
          key = url.searchParams.get('view') ?? url.pathname.split('/').pop()
        const asset = url.pathname.match(/^\/api\/v1\/module-assets\/([a-z-]+)\/(index\.(js|css))$/)
        if (asset && installed.some((m) => m.id === asset[1]))
          return r.fulfill({
            path: (process.env.PANASMS_MODULE_ROOT ?? '../modules') + '/' + asset[1] + '/dist/ui/' + asset[2],
          })
        if (url.pathname.endsWith('/backup/state'))
          return r.fulfill({
            json: {
              jobs: [
                { id: 'one', kind: 'backup', phase: 'backup', status: active ? 'running' : 'succeeded' },
              ],
            },
          })
        if (url.pathname.endsWith('/file-drop/state'))
          return r.fulfill({ json: extra ? { transfer: { id: 'one', status: 'receiving', files: [] } } : {} })
        if (url.pathname.endsWith('/containers/jobs'))
          return r.fulfill({
            json: extra
              ? [
                  {
                    id: 'one',
                    status: 'running',
                    target: 'fixture-app',
                    stage: 'Preparing',
                    action: 'project.apply',
                    created: '2026-01-01T10:00:00Z',
                  },
                ]
              : [],
          })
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
        }
        return Object.hasOwn(values, key)
          ? r.fulfill({ json: values[key] })
          : r.fulfill({ status: 503, json: { error: 'Unavailable' } })
      })
      await page.goto(base + '/terminal')
      await expect.poll(() => !!terminal).toBe(true)
      const trigger = page.locator('.phone-taskbar .activity-menu > summary')
      await expect(trigger.locator('.topbar-badge')).toHaveText('2')
      await expect(trigger).toHaveAccessibleName(text.tasks_2ff08344 + ' (2)')
      await expect(page.locator('.phone-header .terminal-activity')).toHaveCount(0)
      await expect(page.locator('.ongoing-row-more')).toHaveText('+1')
      await trigger.press('Enter')
      const list = page.locator('.phone-taskbar .activity-list')
      await expect(list.locator('a[href="/terminal"]')).toBeVisible()
      await expect(list.locator('a[href="/backup/history"]')).toHaveCount(1)
      await page.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
      await terminal.close()
      await expect(trigger.locator('.topbar-badge')).toHaveText('1')
      active = false
      await expect(trigger.locator('.topbar-badge')).toHaveCount(0, { timeout: 8500 })
      await expect(trigger).toHaveAccessibleName(text.tasks_2ff08344)
      await expect(page.locator('.ongoing-row')).toHaveCount(0)
      extra = true
      containers.send('refresh')
      await expect(trigger.locator('.topbar-badge')).toHaveText('2')
      await trigger.press('Enter')
      await expect(list.locator('a[href="/file-drop/receive"]')).toBeVisible()
      await expect(list.getByText('fixture-app', { exact: true })).toHaveCount(1)
      await page.keyboard.press('Escape')
      extra = false
      containers.send('refresh')
      await expect(trigger.locator('.topbar-badge')).toHaveCount(0)
      await expect(page.locator('.ongoing-row')).toHaveCount(0)
      console.log('PASS', language, theme)
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server?.close()
}
