import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: '/opt/google/chrome/chrome',
  headless: true,
  args: ['--no-sandbox'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, reducedMotion: 'reduce' })
  const errors = [],
    starts = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    window.open = () => null
  })
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname
    let value = {}
    if (path.endsWith('/providers'))
      value = {
        google: { enabled: true, login: true },
        github: { enabled: true, login: true },
        dropbox: { enabled: true, login: false },
        onedrive: { enabled: true, login: false },
      }
    else if (path.includes('/settings/')) {
      const provider = path.split('/').at(-1)
      value = {
        provider,
        clientId: `test-${provider}`,
        secretConfigured: true,
        enabled: true,
        redirectUri: 'https://example.test/callback',
      }
    } else if (path.endsWith('/connections'))
      value = [
        { id: '1', provider: 'github', name: '@alice', email: '', created: 1 },
        { id: '2', provider: 'dropbox', name: 'Alice', email: 'alice@example.test', created: 2 },
      ]
    else if (path.endsWith('/start')) {
      starts.push({ path, body: req.postDataJSON() })
      value = { url: 'https://example.test/authorize' }
    } else if (path.endsWith('/poll')) value = { status: 'pending' }
    else if (path.endsWith('/grants')) value = []
    await route.fulfill({ json: value })
  })
  const base = process.env.EXTERNAL_TEST_URL ?? 'http://127.0.0.1:5173'
  await page.goto(base + '/tests/external-connections.html')
  await expect(page.getByRole('heading', { name: 'External connections', exact: true })).toBeVisible()
  for (const provider of ['Google', 'GitHub', 'Dropbox', 'OneDrive']) {
    // Providers are disclosure groups on one page; opening one closes the previous.
    await page.getByRole('button', { name: provider, exact: true }).click()
    const field = page.getByLabel('Client secret', { exact: true })
    await expect(field).toHaveCount(1)
    await expect(field).toHaveValue('')
    await expect(field).toHaveAttribute('placeholder', '••••••••')
    await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeVisible()
  }
  await expect(page.getByTestId('login').getByRole('button')).toHaveCount(2)
  await page.getByRole('button', { name: 'Link GitHub account', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Link GitHub account' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Your current NAS password').fill('test-only-password')
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(dialog.getByText('Waiting for GitHub authorization…')).toBeVisible()
  await expect(dialog.getByRole('link', { name: 'Open GitHub authorization' })).toBeVisible()
  assert.equal(starts[0].path, '/api/v1/external/github/start')
  assert.equal(starts[0].body.purpose, 'link')
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  const grantHelp = {
    en: {
      backup:
        'GitHub grants full read and write access to repositories. Backup uploads the encrypted PaNasMs platform configuration as a release asset on a draft release in a private repository. Retention may delete older backup releases for this plan in that repository. Your organization may require an administrator to approve access.',
      cloudSync:
        'GitHub grants Cloud Sync read and write access to repositories through the repo permission. Backups download files by default. An administrator can enable auto-push of edits and deletions to tracked files on the checked-out branch. Organization access may require approval.',
    },
    ru: {
      backup:
        'GitHub предоставляет полный доступ на чтение и запись репозиториев. Backup прикрепляет зашифрованную конфигурацию PaNasMs к черновику релиза в приватном репозитории. По правилам хранения модуль может удалять старые релизы резервных копий этого плана в этом репозитории. Организация может потребовать одобрение администратора для доступа.',
      cloudSync:
        'Разрешение repo даёт Cloud Sync доступ к чтению и записи в репозиториях GitHub. По умолчанию модуль только скачивает данные. Администратор может включить автоотправку изменений и удалений отслеживаемых файлов в текущую ветку. Для доступа к организации может потребоваться одобрение.',
    },
    uk: {
      backup:
        'GitHub надає повний доступ на читання та запис репозиторіїв. Backup додає зашифровану конфігурацію PaNasMs до чернетки випуску в приватному репозиторії. За правилами зберігання модуль може видаляти старі резервні випуски цього плану в цьому репозиторії. Організація може вимагати схвалення адміністратора для доступу.',
      cloudSync:
        'Дозвіл repo надає Cloud Sync доступ до читання та запису в репозиторіях GitHub. Типово модуль лише завантажує дані на NAS. Адміністратор може ввімкнути автоматичне надсилання змін і видалень відстежуваних файлів у поточну гілку. Для доступу до організації може знадобитися схвалення.',
    },
  }
  const grantTitle = {
    en: 'Allow GitHub repository access',
    ru: 'Разрешить доступ к репозиториям GitHub',
    uk: 'Дозволити доступ до репозиторіїв GitHub',
  }
  for (const language of ['en', 'ru', 'uk']) {
    await page.goto(base + '/tests/external-connections.html?language=' + language)
    await expect(page.locator('.external-account')).toHaveCount(2)
    await page.goto(base + '/tests/external-connections.html?language=' + language + '&grant-check=true')
    await page.getByTestId('github-backup-grant').getByRole('button').click()
    const backupDialog = page.getByRole('dialog', { name: grantTitle[language] })
    await expect(backupDialog.getByText(grantHelp[language].backup)).toBeVisible()
    await backupDialog.getByRole('button', { name: /Cancel|Отмена|Скасувати/ }).click()
    await page.getByTestId('github-cloud-sync-grant').getByRole('button').click()
    const cloudSyncDialog = page.getByRole('dialog', { name: grantTitle[language] })
    await expect(cloudSyncDialog.getByText(grantHelp[language].cloudSync)).toBeVisible()
    await cloudSyncDialog.getByRole('button', { name: /Cancel|Отмена|Скасувати/ }).click()
    await page.goto(base + '/tests/external-connections.html?language=' + language)
    await expect(page.locator('.external-account')).toHaveCount(2)
    for (const theme of ['light', 'dark']) {
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme
      }, theme)
      for (const width of [1440, 1024, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 900 })
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
          `${language}/${theme}/${width} overflow`,
        )
      }
    }
  }
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto(base + '/tests/external-connections.html')
  for (const theme of ['light', 'dark']) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme
    }, theme)
    await page.screenshot({ path: `/tmp/panasms-external-${theme}.png`, fullPage: true })
  }
  assert.deepEqual(errors, [])
  console.log(
    'PASS provider settings, masked secrets, identity labels, login capabilities, linking dialog, fallback link, three languages and responsive themes',
  )
} finally {
  await browser.close()
}
