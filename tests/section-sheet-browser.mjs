import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
const base = process.env.NAS_ORIGIN ?? 'http://127.0.0.1:15185'
const server = process.env.NAS_ORIGIN
  ? undefined
  : await createServer({ server: { host: '127.0.0.1', port: 15185, strictPort: true } })
await server?.listen()
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome',
  args: ['--no-sandbox'],
})
try {
  for (const language of ['en', 'ru', 'uk']) {
    for (const theme of ['light', 'dark', 'light-glass', 'dark-glass']) {
      const page = await browser.newPage({
        viewport: { width: 768, height: 800 },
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
      await page.goto(base + '/profile/security')
      const root = page.locator('html')
      await expect(root).toHaveAttribute('lang', language)
      await expect(root).toHaveAttribute('data-theme', theme.split('-')[0])
      await expect(root).toHaveAttribute('data-surface', theme.includes('glass') ? 'glass' : 'solid')
      const trigger = page.locator('.section-switcher')
      const sheet = page.locator('.section-sheet')
      for (const width of [768, 639, 640, 1023, 1024]) {
        await page.setViewportSize({ width, height: 800 })
        if (width === 1024) {
          await expect(trigger).toBeHidden()
          await expect(page.locator('.section-layout > .section-nav')).toBeVisible()
          continue
        }
        await trigger.press('Enter')
        await expect(sheet).toBeVisible()
        const box = await sheet.boundingBox()
        assert.ok(Math.abs(box.y + box.height - (width < 640 ? 800 : 784)) < 1)
        assert.equal(box.width, width < 640 ? width : 440)
        await page.keyboard.press('Escape')
        await expect(trigger).toBeFocused()
      }
      if (!process.env.NAS_ORIGIN) {
        await page.goto(base + '/tests/dialogs.html?sections')
        await page.evaluate((theme) => {
          document.documentElement.dataset.theme = theme.split('-')[0]
          document.documentElement.dataset.surface = theme.includes('glass') ? 'glass' : 'solid'
        }, theme)
        for (const width of [639, 640, 768, 1023]) {
          await page.setViewportSize({ width, height: 480 })
          await trigger.press('Enter')
          const body = sheet.locator('.modal-body')
          await expect(body).toBeVisible()
          assert.ok(await body.evaluate((el) => el.scrollHeight > el.clientHeight))
          const last = sheet.locator('.section-nav button').last()
          await last.focus()
          await expect(last).toBeInViewport()
          assert.ok(await body.evaluate((el) => el.scrollTop > 0))
          await last.press('Enter')
          await expect(trigger).toBeFocused()
          await expect(trigger).toContainText('Folder 59')
          await page.getByText('Delete example', { exact: true }).press('Enter')
          const compact = page.getByRole('dialog')
          await expect(compact).toBeVisible()
          const box = await compact.boundingBox()
          if (width < 640) assert.equal(box.y + box.height, 480)
          else assert.ok(Math.abs(box.y + box.height / 2 - 240) < 1)
          await page.keyboard.press('Escape')
          await expect(compact).toBeHidden()
        }
      }
      console.log('PASS', language, theme)
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server?.close()
}
