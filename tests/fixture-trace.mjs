import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

export async function startFixtureTrace(page, baseURL, scenario) {
  const directory = process.env.PANASMS_FIXTURE_TRACE_DIR
  if (!directory) return async () => {}
  if (new URL(baseURL).hostname !== '127.0.0.1') {
    throw new Error('Fixture traces require a loopback test server')
  }
  await mkdir(directory, { recursive: true })
  const tracing = page.context().tracing
  await tracing.start({ screenshots: true, snapshots: true })
  return async (failed = false) => {
    await tracing.stop(failed ? { path: join(directory, scenario + '.zip') } : {})
  }
}
