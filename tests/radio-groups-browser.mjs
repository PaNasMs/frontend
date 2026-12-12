import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const base = process.env.NAS_ORIGIN ?? 'http://127.0.0.1:15186'
const server = process.env.NAS_ORIGIN
  ? undefined
  : await createServer({ server: { host: '127.0.0.1', port: 15186, strictPort: true } })
await server?.listen()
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
        viewport: { width: theme.includes('glass') ? 320 : 1280, height: 800 },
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
      let stored = theme
      let reject = true
      const writes = []
      const periods = []
      await page.route('**/api/v1/**', (r) => {
        const url = new URL(r.request().url()),
          key = url.searchParams.get('view') ?? url.pathname.split('/').pop()
        if (key === 'preferences' && r.request().method() === 'PUT') {
          const { theme: next } = r.request().postDataJSON()
          writes.push(next)
          if (reject) return r.fulfill({ status: 409, json: { error: 'Fixture failure' } })
          stored = next
        }
        if (key === 'history') periods.push(url.searchParams.get('hours'))
        const values = {
          history: [],
          session: { username: 'tester', role: 'user' },
          preferences: { language, theme: stored, taskbar: [], taskbarMobile: [] },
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
      const root = page.locator('html')
      const group = page.getByRole('radiogroup')
      const radios = group.getByRole('radio')
      const checked = group.getByRole('radio', { checked: true })
      async function selectWithArrow(index, key, next) {
        await expect(radios.nth(index)).toBeChecked()
        await radios.nth(index).press(key)
        await expect(radios.nth(next)).toBeFocused()
        await expect(radios.nth(next)).toBeChecked()
        await expect(checked).toHaveCount(1)
        const label = checked.locator('..')
        await expect(label).toHaveCSS('outline-style', 'solid')
        await expect(label).toBeInViewport()
        await expect(checked).toHaveAccessibleName(/\S/)
      }
      await page.goto(base + '/profile/appearance')
      await expect(root).toHaveAttribute('lang', language)
      await expect(group).toHaveAccessibleName(text['ui.theme'])
      const index = themes.indexOf(theme)
      const next = (index + 1) % themes.length
      await selectWithArrow(index, 'ArrowRight', next)
      const section = group.locator('..')
      const cancel = section.getByRole('button', { name: text.cancel_0ec753be, exact: true })
      const save = section.getByRole('button', { name: text.save_4864057d, exact: true })
      await page.keyboard.press('Tab')
      await expect(cancel).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await expect(radios.nth(next)).toBeFocused()
      await cancel.press('Enter')
      await expect(radios.nth(index)).toBeChecked()
      await expect(radios.nth(index)).toBeFocused()
      await expect(save).toBeDisabled()
      assert.deepEqual(writes, [])
      await selectWithArrow(index, 'ArrowDown', next)
      await save.press('Enter')
      await expect(section).toContainText('Fixture failure')
      await expect(radios.nth(next)).toBeChecked()
      await selectWithArrow(next, 'ArrowLeft', index)
      await expect(save).toBeDisabled()
      await expect(cancel).toBeEnabled()
      await cancel.press('Enter')
      await expect(section).not.toContainText('Fixture failure')
      assert.deepEqual(writes, [themes[next]])
      await selectWithArrow(index, 'ArrowDown', next)
      reject = false
      await save.press('Enter')
      await expect(section).not.toContainText('Fixture failure')
      await expect(cancel).toBeDisabled()
      await expect.poll(() => [...writes]).toEqual([themes[next], themes[next]])
      await expect(root).toHaveAttribute('data-theme', themes[next].split('-')[0])
      await expect(root).toHaveAttribute('data-surface', themes[next].includes('glass') ? 'glass' : 'solid')
      await page.reload()
      await expect(radios.nth(next)).toBeChecked()
      await expect(root).toHaveAttribute('data-theme', themes[next].split('-')[0])
      await expect(root).toHaveAttribute('data-surface', themes[next].includes('glass') ? 'glass' : 'solid')
      await page.goto(base + '/history?disk=test')
      await expect(group).toHaveAccessibleName(text.period_b2822e2b)
      await selectWithArrow(1, 'ArrowLeft', 0)
      await expect.poll(() => periods.includes('1')).toBe(true)
      await selectWithArrow(0, 'ArrowUp', 2)
      await expect.poll(() => periods.includes('168')).toBe(true)
      assert.equal(new URL(page.url()).searchParams.get('disk'), 'test')
      await page.keyboard.press('Shift+Tab')
      await expect(group.locator(':focus')).toHaveCount(0)
      await page.keyboard.press('Tab')
      await expect(radios.nth(2)).toBeFocused()
      await selectWithArrow(2, 'ArrowLeft', 1)
      await expect.poll(() => new URL(page.url()).searchParams.get('hours')).toBeNull()
      console.log('PASS', language, theme)
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server?.close()
}
