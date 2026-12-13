import { chromium, expect } from '@playwright/test'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome',
  args: ['--no-sandbox'],
})
try {
  for (const route of ['/modules', '/modules/sample']) {
    const page = await browser.newPage()
    let removed = false
    await page.routeWebSocket('**/api/v1/**', () => {})
    await page.route('**/api/v1/**', async (r) => {
      const url = new URL(r.request().url()),
        key = url.searchParams.get('view') ?? url.pathname.split('/').pop()
      if (key === 'run') {
        const { action } = r.request().postDataJSON()
        expect(action).toBe('module.remove')
        removed = true
      }
      const values = {
        session: { username: 'tester', role: 'admin' },
        preferences: { language: 'en', taskbar: [], taskbarMobile: [] },
        profile: { groups: [], keys: [] },
        modules: {
          installed: removed
            ? []
            : [
                {
                  id: 'sample',
                  title: 'Notes',
                  version: '1.0',
                  enabled: false,
                  requiredBy: [],
                  dependencies: {},
                  packages: {},
                },
              ],
        },
        'module-catalog': { available: [], errors: [] },
        plan: { target: 'sample', details: ['Delete Notes'], fingerprint: 'test', confirmation: 'test' },
        run: { id: 'test' },
        jobs: removed
          ? [{ id: 'test', status: 'succeeded', result:{},created:'2026-01-01T10:00:00Z', action: 'module.remove', target: 'sample', stage: 'Done' }]
          : [],
        notifications: [],
        storage: { devices: [], mounts: [], arrays: [] },
        avatar: {},
        wallpaper: {},
      }
      return Object.hasOwn(values, key)
        ? r.fulfill({ json: values[key] })
        : r.fulfill({ status: 503, json: { error: 'Unavailable' } })
    })
    await page.goto((process.env.NAS_ORIGIN ?? 'http://127.0.0.1:15178') + route)
    const trigger = page.getByRole('button', { name: 'Delete Notes' })
    await trigger.press('Enter')
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
    await expect(trigger).toBeFocused()
    await trigger.press('Enter')
    await page.locator('[role=dialog] .modal-footer .danger').click()
    await expect.poll(() => removed).toBe(true)
    await expect(page.locator('.module-empty').first()).toBeVisible()
    await expect(page.locator('.module-page-title h1')).toBeFocused()
    await expect(trigger).toHaveCount(0)
    console.log('PASS', route)
    await page.close()
  }
} finally {
  await browser.close()
}
