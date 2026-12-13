import { readFile } from 'node:fs/promises'
import { chromium, expect } from '@playwright/test'

const origin = process.env.NAS_ORIGIN ?? 'http://127.0.0.1:15178'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome',
  args: ['--no-sandbox'],
})

async function check(language, theme, text) {
  const page = await browser.newPage({ viewport: { width: 320, height: 840 } })
  let hardware = 'both'
  const access = () => ({
    config: {
      enabled: false,
      adapter: '',
      ssid: 'Test NAS',
      password: '12345678',
      band: 'auto',
      delay: 90,
      onLoss: true,
      usb: false,
    },
    devices:
      hardware === 'wifi' || hardware === 'both'
        ? [
            {
              name: 'wlan0',
              mac: '02:00:00:00:00:01',
              ap: true,
              kind: 'wifi',
              reserved: false,
              bands: ['bg'],
              addresses: [],
            },
          ]
        : [],
    state: { phase: 'disabled', clients: 0, usbState: 'disabled' },
    usb: {
      available: hardware === 'usb' || hardware === 'both',
      port: 'USB-C',
      reason: 'unsupported',
      reboot: false,
    },
  })
  await page.routeWebSocket('**/api/v1/**', () => {})
  await page.route('**/api/v1/**', (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const key = url.searchParams.get('view') ?? url.pathname.split('/').pop()
    const values = {
      session: { username: 'tester', role: 'admin' },
      preferences: { language, theme, taskbar: [], taskbarMobile: [] },
      profile: { groups: [], keys: [], name: 'Tester' },
      modules: { installed: [] },
      notifications: [],
      jobs: [],
      storage: { devices: [], mounts: [], arrays: [] },
      avatar: {},
      wallpaper: {},
      'network-access': access(),
    }
    return Object.hasOwn(values, key)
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

  const link = (part) => origin + '/settings/network/' + part
  async function checkTarget(part, message) {
    const heading = page.getByRole('heading', { name: text['access.' + part], exact: true })
    await expect(heading).toBeFocused()
    await expect(heading).toBeInViewport()
    await expect(page).toHaveURL(link(part))
    if (message) await expect(page.getByText(text['access.' + message], { exact: true })).toBeVisible()
  }
  await page.goto(link('usb'))
  await checkTarget('usb')
  await page.keyboard.press('Tab')
  await expect(
    page.locator('section').filter({ hasText: text['access.usbHelp'] }).getByRole('checkbox'),
  ).toBeFocused()
  await page.reload()
  await checkTarget('usb')
  await page.goto(link('fallback'))
  await checkTarget('fallback')
  await page.goBack()
  await checkTarget('usb')
  hardware = 'wifi'
  await page.reload()
  await checkTarget('usb', 'usbState.unsupported')
  if (language === 'en' && theme === 'light') {
    const ssid = page.getByLabel(text['access.ssid'], { exact: true })
    await ssid.fill('Edited Wi-Fi')
    hardware = 'both'
    await expect(page.getByText(text['access.usbHelp'])).toBeVisible({ timeout: 16000 })
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    await expect(ssid).toBeFocused()
    await expect(ssid).toHaveValue('Edited Wi-Fi')
    hardware = 'wifi'
  }
  await page.goto(link('fallback'))
  await checkTarget('fallback')
  hardware = 'usb'
  await page.reload()
  await checkTarget('fallback', 'noAdapter')
  await page.goto(origin + '/settings/network')
  await checkTarget('usb')
  hardware = 'none'
  await page.reload()
  await checkTarget('usb', 'noFeatures')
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
