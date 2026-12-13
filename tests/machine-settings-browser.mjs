import { readFile } from 'node:fs/promises'
import { chromium, expect } from '@playwright/test'

const origin = process.env.NAS_ORIGIN ?? 'http://127.0.0.1:15178'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome',
  args: ['--no-sandbox'],
})

async function check(language, theme, text) {
  const page = await browser.newPage({ viewport: { width: 320, height: 840 } })

  const settings = {
    zone: 'Europe/Warsaw',
    zones: ['Europe/Warsaw', 'UTC'],
    now: new Date().toISOString(),
    ntp: true,
    canNtp: true,
    synced: true,
    ssh: 'active',
    boot: 'enabled',
    socket: false,
    certificate: {
      enabled: true,
      renewable: true,
      subject: 'CN=nas',
      expires: new Date().toISOString(),
      fingerprint: 'B'.repeat(64),
    },
  }
  const actions = [],
    ids = []
  let failure = ''
  await page.routeWebSocket('**/api/v1/**', () => {})
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    const key = url.searchParams.get('view') ?? url.pathname.split('/').pop()
    if (key === 'plan' && failure === 'denied')
      return route.fulfill({ status: 403, json: { error: 'Denied' } })
    if (key === 'run') {
      ids.push(route.request().postDataJSON().id)
      if (failure === 'lost') return route.abort()
      const { action } = route.request().postDataJSON()
      actions.push(action)
      if (action === 'system.ntp') settings.ntp = false
    }
    const values = {
      session: { username: 'tester', role: 'admin' },
      preferences: { language, theme, taskbar: [], taskbarMobile: [] },
      profile: { groups: [], keys: [], name: 'Tester' },
      modules: { installed: [] },
      notifications: [],
      storage: { devices: [], mounts: [], arrays: [] },
      'machine-settings': settings,
      plan: { fingerprint: 'f', confirmation: 'no' },
      run: { id: 'job' },
      jobs: actions.length ? [{ id: 'job', status: 'succeeded' }] : [],
    }
    return values[key]
      ? route.fulfill({ json: values[key] })
      : route.fulfill({ status: 503, json: { error: 'Unavailable' } })
  })
  await page.addInitScript(
    ({ language, theme }) => {
      localStorage.setItem('panasms-guest-language', language)
      localStorage.setItem('panasms-guest-theme', theme)
    },
    { language, theme },
  )

  await page.goto(origin + '/settings/general')
  const button = (key) => page.getByRole('button', { name: text['machine.' + key], exact: true })
  const modal = page.getByRole('dialog')
  const confirm = () => modal.getByRole('button', { name: text['machine.no'], exact: true }).click()
  await button('stop').click()
  await expect(modal).toContainText(text['machine.sshWarning'])
  await page.keyboard.press('Escape')
  await expect(modal).toBeHidden()
  await expect(button('renew')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.setViewportSize({ width: 1440, height: 940 })
  for (const mode of ['denied', 'lost', '']) {
    failure = mode
    await button('no').click()
    if (mode === 'denied') await expect(button('no')).toBeEnabled()
    else await confirm()
    await expect(modal).toBeHidden()
    if (mode) expect(actions).toEqual([])
  }
  await expect(page.locator('input[type=datetime-local]')).toBeVisible()
  expect(actions).toEqual(['system.ntp'])
  expect(ids).toEqual([ids[0], ids[0]])
  await page.close()
  console.log('PASS', language, theme)
}
try {
  for (const language of ['en', 'ru', 'uk']) {
    const text = JSON.parse(
      await readFile(new URL('../src/i18n/locales/' + language + '.json', import.meta.url)),
    )
    for (const theme of ['light', 'dark', 'light-glass', 'dark-glass']) await check(language, theme, text)
  }
} finally {
  await browser.close()
}
