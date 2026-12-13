import { chromium, expect } from '@playwright/test'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome',
  args: ['--no-sandbox'],
})
try {
  for (const width of [320, 1440]) {
    const touch = width === 320
    const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: touch })
    for (const lang of ['en', 'ru', 'uk'])
      for (const theme of ['light', 'dark'])
        for (const surface of ['solid', 'glass'])
          for (const mode of ['normal', 'sharing', 'disabled', 'busy']) {
            const params = new URLSearchParams({ lang, theme, surface, mode })
            await page.goto(
              (process.env.FRONTEND_TEST_URL ?? 'http://127.0.0.1:15178') +
                '/tests/network-drafts.html?' +
                params,
            )
            const control = page.getByRole('switch', { name: 'Wi-Fi · wlan-fixture0' })
            await expect(control).toBeVisible()
            await control.scrollIntoViewIfNeeded()
            const box = await control.boundingBox()
            console.log(width, params.toString(), box.width, box.height)

            expect(box.width).toBeGreaterThanOrEqual(44)
            expect(box.height).toBeGreaterThanOrEqual(44)
            const track = await control.locator('.wifi-radio-track').boundingBox()
            expect(track.width).toBe(44)
            expect(track.height).toBe(26)
            const activate = () =>
              touch ? page.touchscreen.tap(box.x + 6, box.y + 5) : page.mouse.click(box.x + 6, box.y + 5)
            if (['disabled', 'busy'].includes(mode)) {
              await expect(control).toBeDisabled()
              await activate()
              await expect(page.getByRole('dialog')).toHaveCount(0)
            } else {
              await activate()
              await expect(page.getByRole('dialog')).toBeVisible()
              await page.keyboard.press('Escape')
              await expect(control).toBeFocused()
              await expect(control).toHaveCSS('outline-style', 'solid')
              await control.press('Space')
              await expect(page.getByRole('dialog')).toBeVisible()
              await page.keyboard.press('Escape')
              await expect(page.getByRole('dialog')).toHaveCount(0)
            }
            expect(await page.evaluate(() => window.networkDraftFixture.writes)).toEqual([])
          }
    await page.close()
  }
} finally {
  await browser.close()
}
