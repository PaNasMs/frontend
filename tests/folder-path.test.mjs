import { loadTypeScript } from './helpers/typescript.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
const { cleanFolder, withinFolder, crumbPath } = loadTypeScript(
  new URL('../src/shared/folder-path.ts', import.meta.url),
)

test('folder navigation preserves root and directory boundaries', () => {
  assert.equal(cleanFolder(''), '')
  assert.equal(cleanFolder('/'), '/')
  assert.equal(cleanFolder('/srv///'), '/srv')
  assert.ok(withinFolder('/srv', '/'))
  assert.ok(withinFolder('/data/docs', '/data/'))
  assert.ok(!withinFolder('/data-other', '/data'))
  assert.ok(!withinFolder('/srv', ''))
  assert.equal(crumbPath(['/', 'srv', 'docs'], 0), '/')
  assert.equal(crumbPath(['/', 'srv', 'docs'], 2), '/srv/docs')
  assert.equal(crumbPath(['/data', 'docs'], 1), '/data/docs')
})
