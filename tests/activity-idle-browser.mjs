import { chromium, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
const base = process.env.NAS_ORIGIN ?? 'http://127.0.0.1:15178'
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
      let jobs = [],
        sessions = 0,
        reads = 0
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.clock.install()
      await page.routeWebSocket('**/api/v1/**', () => {})
      await page.addInitScript(() => {
        window.ticks = 0
        window.commits = 0
        const original = window.setInterval
        window.setInterval = (callback, delay, ...args) =>
          original(
            delay === 1000
              ? (...a) => {
                  window.ticks++
                  callback(...a)
                }
              : callback,
            delay,
            ...args,
          )
        window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
          renderers: new Map(),
          supportsFiber: true,
          inject: () => 1,
          onCommitFiberRoot: () => window.commits++,
          onCommitFiberUnmount: () => {},
        }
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
        if (key === 'sessions' || key === 'account-sessions') sessions++
        if (key === 'jobs') reads++
        const values = {
          session: { username: 'tester', role: 'user' },
          preferences: { language, theme, taskbar: [], taskbarMobile: [] },
          profile: { username: 'tester', name: 'Tester', keys: [], groups: [] },
          jobs,
          modules: { installed: [] },
          notifications: [],
          storage: { devices: [], mounts: [], arrays: [] },
          avatar: {},
          wallpaper: {},
          sessions: [],
          'account-sessions': [],
          connections: [],
          grants: [],
        }
        return r.fulfill({ json: values[key] ?? [] })
      })
      await page.goto(base + '/profile/account')
      const trigger = page.locator('.phone-taskbar .activity-menu > summary')
      await expect(trigger).toBeVisible()
      await page.clock.runFor(500)
      async function measure(label, ms) {
        const before = reads
        await page.evaluate(() => {
          window.ticks = window.commits = 0
        })
        for (let i = 0; i < ms; i += 500) {
          await page.clock.runFor(Math.min(500, ms - i))
          await page.evaluate(() => document.readyState)
        }
        const stats = await page.evaluate(() => ({ ticks: window.ticks, commits: window.commits }))
        console.log(language, theme, label, stats, reads - before, sessions)
        return stats
      }
      const idle = await measure('closed', 11000)
      await expect(trigger).toHaveAccessibleName(text.tasks_2ff08344)
      await trigger.press('Enter')
      await expect(page.locator('.phone-taskbar .activity-list')).toBeVisible()
      const open = await measure('open', 4100)
      await page.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
      const previousReads = reads
      jobs = [
        {
          id: 'one',
          status: 'running',
          target: 'fixture',
          stage: 'Working',
          action: 'fixture.job',
          percent: 34,
          created: new Date((await page.evaluate(() => Date.now())) - 7000).toISOString(),
        },
      ]
      await page.evaluate(() =>
        window.dispatchEvent(new CustomEvent('panasms:job-accepted', { detail: { id: 'one' } })),
      )
      await expect.poll(() => reads).toBeGreaterThan(previousReads)
      await measure('active', 6000)
      await expect(page.locator('.ongoing-row progress')).toHaveAttribute('value', '34')
      await expect(trigger.locator('.topbar-badge')).toHaveText('1')
      expect(idle.ticks + open.ticks).toBe(0)
      expect(sessions).toBe(0)
      await page.goto(base + '/profile/activity')
      await expect.poll(() => sessions).toBeGreaterThanOrEqual(2)
      const count = sessions
      await page.clock.runFor(11000)
      await expect.poll(() => sessions).toBeGreaterThan(count)
      expect(errors).toEqual([])
      await page.close()
    }
  }
} finally {
  await browser.close()
}
