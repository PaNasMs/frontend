import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const base = process.env.NAS_ORIGIN ?? 'http://127.0.0.1:15188'
const server = process.env.NAS_ORIGIN
  ? undefined
  : await createServer({ server: { host: '127.0.0.1', port: 15188, strictPort: true } })
await server?.listen()
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome',
  args: ['--no-sandbox'],
})
try {
  for (const language of ['en', 'ru', 'uk']) {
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
        if (key === 'image' && process.env.TEST_WALLPAPER)
          return r.fulfill({ path: process.env.TEST_WALLPAPER })
        const values = {
          session: { username: 'tester', role: 'user' },
          preferences: { language, theme, taskbar: [], taskbarMobile: [] },
          profile: { groups: [], keys: [], name: 'Tester' },
          modules: { installed: [] },
          notifications: [],
          jobs: [],
          avatar: {},
          wallpaper: { version: process.env.TEST_WALLPAPER ? 'photo' : '' },
        }
        return Object.hasOwn(values, key)
          ? r.fulfill({ json: values[key] })
          : r.fulfill({ status: 503, json: { error: 'Unavailable' } })
      })
      await page.goto(base + '/profile/appearance')
      const root = page.locator('html')
      const glass = theme.endsWith('-glass')
      await expect(root).toHaveAttribute('lang', language)
      await expect(root).toHaveAttribute('data-surface', glass ? 'glass' : 'solid')
      await expect(root).toHaveAttribute('data-theme', theme.split('-')[0])
      if (process.env.TEST_WALLPAPER) {
        await page.locator('.desktop-wallpaper').evaluate(async (el) => {
          const image = new Image()
          image.src = el.style.backgroundImage.slice(5, -2)
          await image.decode()
        })
      }
      const cdp = await page.context().newCDPSession(page)
      const launcher = page.locator('.app-launcher:visible').first()
      const menu = page.locator('.app-launcher-menu:visible')
      const panel = page.locator('.profile-settings > .settings-content').first()
      const solid = theme.startsWith('light') ? 'rgb(255, 255, 255)' : 'rgb(32, 38, 47)'
      await launcher.press('Enter')
      await expect(menu).toBeVisible()
      for (const reduced of [false, true, false]) {
        await cdp.send('Emulation.setEmulatedMedia', {
          features: [{ name: 'prefers-reduced-transparency', value: reduced ? 'reduce' : 'no-preference' }],
        })
        assert.equal(
          await page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches),
          reduced,
        )
        const translucent = glass && !reduced
        await expect(panel).toHaveCSS('backdrop-filter', translucent ? /blur/ : 'none')
        await expect(panel).toHaveCSS('background-color', translucent ? /^rgba\(/ : solid)
        await expect(menu).toHaveCSS('background-color', solid)
        await expect(menu).toHaveCSS('backdrop-filter', 'none')
      }
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      await expect(launcher).toBeFocused()
      console.log('PASS', language, theme)
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server?.close()
}
