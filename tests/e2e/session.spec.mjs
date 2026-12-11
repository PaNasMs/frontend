import { test, expect } from '@playwright/test'

test('local user session survives page reload', async ({ page }) => {
  const writes = []
  await page.route('**/api/v1/**', async (route) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) {
      writes.push(route.request().method() + ' ' + new URL(route.request().url()).pathname)
      return route.abort()
    }
    await route.continue()
  })
  await page.goto('/profile/appearance')
  await expect(page.getByRole('radiogroup').first()).toBeVisible()
  await expect(page.locator('.login-form')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('radiogroup').first()).toBeVisible()
  const session = await page.request.get('/api/v1/session')
  expect(session.ok()).toBe(true)
  expect((await session.json()).username).toBe(process.env.PANASMS_E2E_USERNAME)
  expect(writes).toEqual([])
})
