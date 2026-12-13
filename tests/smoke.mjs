import { chromium, expect } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const directory = process.env.PANASMS_SMOKE_DIR
if (!directory) throw new Error('PANASMS_SMOKE_DIR is required; launch Go TestBrowserHarness first')
const { url, token, user } = JSON.parse(await readFile(`${directory}/connection.json`, 'utf8'))
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/opt/google/chrome/chrome',
  headless: true,
  args: ['--no-sandbox'],
})
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  await page.locator('form.login-form .login-submit').waitFor()
  await page.screenshot({ path: `${directory}/login.png`, fullPage: true })
  await context.addCookies([
    { name: 'panasms_session', value: token, url, httpOnly: true, sameSite: 'Strict' },
  ])
  const [events] = await Promise.all([
    page.waitForEvent('websocket', (socket) => socket.url().endsWith('/api/v1/events')),
    page.reload(),
  ])
  const initialPreferences = await page.evaluate(async () =>
    fetch('/api/v1/preferences').then((r) => r.json()),
  )
  const button = (name) => page.getByRole('button', { name, exact: true })
  const desktop = page.getByRole('heading', { name: 'Desktop', exact: true })
  await expect(desktop).toBeVisible()
  await events.waitForEvent('framereceived', { timeout: 15000 })
  assert.equal(events.isClosed(), false)
  await page.screenshot({ path: `${directory}/desktop.png`, fullPage: true })
  await button('Customize desktop').click()
  await button('Move Processor').click()
  const cell = page.locator('.empty-cell').last()
  const y = await cell.evaluate((el) => Number(el.style.gridRowStart) - 2)
  await button(`Cell 1, ${y + 1}`).click()
  await button('Save layouts').click()
  await expect(button('Customize desktop')).toBeVisible()
  const prefs = await page.evaluate(async () => fetch('/api/v1/preferences').then((r) => r.json()))
  const processor = prefs.desktopLayouts.wide.find((tile) => tile.kind === 'cpu')
  assert.deepEqual([processor.x, processor.y], [0, y])
  const pinned = page.getByRole('navigation', { name: 'Pinned sections' })
  await pinned.getByRole('link', { name: 'Users', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Users and groups' })).toBeVisible()
  await expect(page.locator('.user-card').getByText(user, { exact: true }).first()).toBeVisible()
  await page.getByRole('checkbox', { name: 'Show system accounts and groups' }).click()
  await expect(page.getByText('root', { exact: true }).first()).toBeVisible()
  await page.getByRole('tab', { name: 'Groups', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'sudo', exact: true })).toBeVisible()
  await pinned.getByRole('link', { name: 'Disks and storage' }).click()
  await page.getByRole('tab', { name: 'Partitions and mounts' }).click()
  await expect(
    page.getByRole('tabpanel').getByRole('img', { name: 'Mounted', exact: true }).first(),
  ).toBeVisible()
  await page.goto(url + '/profile/appearance')
  await expect(page.locator('input[name=profile-theme]:checked')).toHaveValue(initialPreferences.theme)
  const theme = initialPreferences.theme === 'light' ? 'Dark' : 'Light'
  const option = page.getByRole('radio', { name: theme, exact: true })
  await option.press('Space')
  const saved = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/preferences') && response.request().method() === 'PUT',
  )
  await button('Save').click()
  assert.ok((await saved).ok())
  await expect(button('Save')).toBeDisabled()
  await page.reload()
  await expect(option).toBeChecked()
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase())
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto(url)
    await expect(desktop).toBeVisible()
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'horizontal overflow on mobile',
    )
  }
  await page.screenshot({ path: `${directory}/mobile.png`, fullPage: true })
  await page.evaluate(async (prefs) => {
    const r = await fetch('/api/v1/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-PaNasMs-Request': '1' },
      body: JSON.stringify(prefs),
    })
    if (!r.ok) throw new Error('restore preferences failed')
  }, initialPreferences)
  await page.locator('.user-avatar:visible').click()
  await button('Sign out').click()
  await page.locator('form.login-form .login-submit').waitFor()
  assert.equal((await context.request.get(`${url}/api/v1/users`)).status(), 401)
  assert.deepEqual(errors, [])
  console.log(
    'PASS: real Linux inventory, WebSocket, layout persistence, users/groups, mounts, settings/theme, mobile, logout',
  )
} catch (e) {
  for (const c of browser.contexts()) {
    for (const p of c.pages()) {
      await p.screenshot({ path: `${directory}/failure.png`, fullPage: true })
      console.error((await p.locator('body').innerText()).slice(-2000))
    }
  }
  throw e
} finally {
  await browser.close()
  await writeFile(`${directory}/done`, 'done')
}
