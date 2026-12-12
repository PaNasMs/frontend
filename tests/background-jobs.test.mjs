import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { QueryClient } from '@tanstack/react-query'

const exports = {}
const code = ts.transpileModule(
  readFileSync(new URL('../src/app/background-jobs.ts', import.meta.url), 'utf8'),
  {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  },
).outputText
vm.runInNewContext(code, { exports, window: new EventTarget(), CustomEvent })

test('accepted IDs survive missed polls and refresh only the affected queries at completion', () => {
  const client = new QueryClient()
  const stop = exports.followJobs(client)
  for (const key of [
    'sharing',
    'nfs',
    'jobs',
    'network',
    'files',
    'files-git',
    'file-places',
    'folder-permissions',
  ])
    client.setQueryData([key], [])
  const stale = (key) => client.getQueryState([key]).isInvalidated
  exports.handOff('a', 'share.save')
  assert.ok(stale('jobs'))
  client.setQueryData(['jobs'], [{ id: 'b', action: 'share.save', status: 'succeeded' }])
  assert.equal(stale('sharing'), false)
  client.setQueryData(['jobs'], [{ id: 'a', action: 'share.save', status: 'succeeded' }])
  assert.ok(stale('sharing') && stale('nfs'))
  assert.equal(stale('network'), false)
  client.setQueryData(['sharing'], [])
  client.setQueryData(['jobs'], [{ id: 'a', action: 'share.save', status: 'succeeded' }])
  assert.equal(stale('sharing'), false)
  stop()
  client.setQueryData(['jobs'], [{ id: 'git', action: 'file.git-switch', status: 'running' }])
  const reconnect = exports.followJobs(client)
  client.setQueryData(['jobs'], [{ id: 'git', action: 'file.git-switch', status: 'failed' }])
  assert.ok(stale('files') && stale('files-git'))
  exports.handOff('access', 'file.permissions')
  client.setQueryData(['jobs'], [{ id: 'access', action: 'file.permissions', status: 'interrupted' }])
  assert.ok(stale('folder-permissions'))
  reconnect()
  client.clear()
})
