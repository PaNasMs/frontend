import { chromium } from '@playwright/test'
import { mkdir, chmod } from 'node:fs/promises'

export default async function login(config) {
  const baseURL = process.env.PANASMS_E2E_URL
  const username = process.env.PANASMS_E2E_USERNAME
  const password = process.env.PANASMS_E2E_PASSWORD
  if (!baseURL || !username || !password) {
    throw new Error(
      'Set PANASMS_E2E_URL, PANASMS_E2E_USERNAME and PANASMS_E2E_PASSWORD for a dedicated local test account.',
    )
  }
  const browser = await chromium.launch(config.projects[0].use.launchOptions)
  const context = await browser.newContext({ baseURL })
  try {
    const page = await context.newPage()
    await page.goto('/')
    await page.locator('input[autocomplete="username"]').fill(username)
    await page.locator('input[autocomplete="current-password"]').fill(password)
    const response = page.waitForResponse(
      (r) => r.url() === new URL('/api/v1/login', baseURL).href && r.request().method() === 'POST',
    )
    await page.locator('form.login-form .login-submit').click()
    if (!(await response).ok()) throw new Error('Local sign-in failed')
    const session = await context.request.get('/api/v1/session')
    if (!session.ok() || (await session.json()).username !== username)
      throw new Error('Local session verification failed')
    const directory = 'test-results/.auth'
    await mkdir(directory, { recursive: true, mode: 0o700 })
    await chmod(directory, 0o700)
    await context.storageState({ path: directory + '/local-user.json' })
    await chmod(directory + '/local-user.json', 0o600)
  } catch {
    await context.request
      .post('/api/v1/logout', { headers: { Origin: new URL(baseURL).origin, 'X-PaNasMs-Request': '1' } })
      .catch(() => {})
    throw new Error(
      'E2E local sign-in failed. Check the URL, local account credentials and account access. Login traces and screenshots are disabled.',
    )
  } finally {
    delete process.env.PANASMS_E2E_PASSWORD
    await browser.close()
  }
}
