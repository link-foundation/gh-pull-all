#!/usr/bin/env node
import assert from 'node:assert/strict'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createFakeGhCli, createLocalRemoteRepository, createTestDir, runGhPullAll } from './common-test-utils.mjs'

const root = createTestDir('integration')
const dir = path.join(root, 'repos')
try {
  const { url } = await createLocalRemoteRepository(root, 'origin')
  const names = ['api-gateway', 'telegram-bot', 'clean', 'dirty-one', 'dirty-two']
  const { env } = await createFakeGhCli(path.join(root, 'bin'), names.map(name => ({ name, url })))
  const run = async (flags, concurrency, failed) => {
    const { output } = await runGhPullAll(['--org', 'test', '--dir', dir, ...flags], { cwd: root, env })
    assert.match(output, /Using gh CLI to fetch repositories/)
    assert.ok(output.includes(`Concurrency: ${concurrency}`), output)
    assert.match(output, /Error #1/)
    assert.match(output, /❌ Errors:/)
    assert.match(output, /destination path.*already exists/)
    assert.match(output, /📊 Summary:/)
    assert.ok(output.includes(`Failed: ${failed}`), output)
    return output
  }

  await mkdir(dir)
  for (const name of ['api-gateway', 'telegram-bot']) await writeFile(path.join(dir, name), 'conflict')
  const initial = await run(['--threads', '3', '--no-live-updates'], '3 threads (parallel)', 2)
  assert.match(initial, /Cloned: 3/)
  assert.match(initial, /Error #2/)

  const dirty = ['dirty-one', 'dirty-two'].map(name => path.join(dir, name, 'README.md'))
  for (const file of dirty) await writeFile(file, 'local edits')
  const parallel = await run(['--threads', '2', '--no-live-updates'], '2 threads (parallel)', 2)
  await rm(path.join(dir, 'api-gateway'))
  const sequential = await run(['--single-thread'], '1 thread (sequential)', 1)
  for (const output of [parallel, sequential]) {
    assert.match(output, /Successfully pulled/)
    assert.match(output, /Has uncommitted changes, skipped.*\.\.\./)
    assert.match(output, /🔄 Uncommitted changes: 2/)
  }
  assert.match(sequential, /Cloned: 1/)
  for (const file of dirty) assert.equal(await readFile(file, 'utf8'), 'local edits')
  assert.equal(await readFile(path.join(dir, 'api-gateway', 'README.md'), 'utf8'), '# origin\n')
  assert.equal(await readFile(path.join(dir, 'telegram-bot'), 'utf8'), 'conflict')
} finally {
  await rm(root, { recursive: true, force: true })
}
