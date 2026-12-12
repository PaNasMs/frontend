import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import { readFile } from 'node:fs/promises'
const base = process.env.NAS_ORIGIN ?? 'http://127.0.0.1:15187'
const server = process.env.NAS_ORIGIN
  ? undefined
  : await createServer({ server: { host: '127.0.0.1', port: 15187, strictPort: true } })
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
        viewport: { width: 1280, height: 800 },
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
      await page.route('**/api/v1/**', (r) => {
        const url = new URL(r.request().url()),
          key = url.searchParams.get('view') ?? url.pathname.split('/').pop()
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
      await page.goto(base + '/profile/appearance')
      const launcher = page.locator('.app-launcher:visible').first()
      const tooltip = page.locator('#interface-tooltip')
      await expect(launcher).toBeVisible()
      await page.clock.install()
      const toast = page.locator('.notification-toast')
      const close = toast.locator('.toast-close')
      const notify = async () => {
        await page.evaluate(() => window.dispatchEvent(new CustomEvent('panasms:toast', { detail: 'Saved' })))
        await expect(toast).toBeVisible()
      }
      const away = () => page.mouse.move(640, 400)
      await launcher.hover()
      await expect(tooltip).toHaveText(text.applications_946ee087)
      const button = await launcher.boundingBox()
      const box = await tooltip.boundingBox()
      await expect(launcher).toHaveAttribute('aria-describedby', /interface-tooltip/)
      await page.mouse.move(button.x + button.width / 2, button.y + button.height + 4)
      await page.clock.fastForward(650)
      await expect(tooltip).toBeVisible()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 10 })
      await expect(tooltip).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(tooltip).toBeHidden()
      await away()
      await launcher.focus()
      await expect(tooltip).toBeVisible()
      await launcher.hover()
      await away()
      await expect(tooltip).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(tooltip).toBeHidden()
      await expect(launcher).toBeFocused()
      await expect(launcher).not.toHaveAttribute('aria-describedby', /interface-tooltip/)
      await notify()
      await toast.hover()
      await close.focus()
      await away()
      await page.clock.fastForward(8500)
      await expect(close).toBeFocused()
      await toast.hover()
      await launcher.focus()
      await page.clock.fastForward(8500)
      await expect(toast).toBeVisible()
      await away()
      await page.clock.fastForward(7000)
      await expect(toast).toBeVisible()
      await page.clock.fastForward(1500)
      await expect(toast).toHaveCount(0)
      await notify()
      await close.press('Enter')
      await expect(toast).toHaveCount(0)
      await notify()
      await page.clock.fastForward(8500)
      await expect(toast).toHaveCount(0)
      console.log('PASS', language, theme)
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server?.close()
}
