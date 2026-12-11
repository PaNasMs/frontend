import { request } from '@playwright/test'
import { access, rm } from 'node:fs/promises'

export default async function logout() {
  const path = 'test-results/.auth/local-user.json'
  try {
    await access(path)
  } catch {
    return
  }
  let context
  try {
    context = await request.newContext({ baseURL: process.env.PANASMS_E2E_URL, storageState: path })
    const response = await context.post('/api/v1/logout', {
      headers: { Origin: new URL(process.env.PANASMS_E2E_URL).origin, 'X-PaNasMs-Request': '1' },
    })
    if (!response.ok()) throw new Error('E2E session logout failed')
    if ((await context.get('/api/v1/session')).status() !== 401)
      throw new Error('E2E session remained active after logout')
  } finally {
    await context?.dispose()
    await rm(path, { force: true })
  }
}
