#!/usr/bin/env node
import assert from 'node:assert/strict'
import { readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createFakeGhCli, createLocalRemoteRepository, createTestDir, runGhPullAll } from './common-test-utils.mjs'

const dir = createTestDir('file-ops')
try {
  const { url } = await createLocalRemoteRepository(dir, 'origin')
  const { env } = await createFakeGhCli(path.join(dir, 'bin'), [
    { name: 'valid', url },
    { name: 'missing', url: pathToFileURL(path.join(dir, 'absent')).href },
    { name: 'conflict', url }
  ])
  await writeFile(path.join(dir, 'conflict'), 'existing file')
  const run = () => runGhPullAll(['--user', 'test', '--single-thread'], { cwd: dir, env })
  const first = await run()
  assert.match(first.output, /Cloned: 1/)
  assert.match(first.output, /Failed: 2/)
  assert.match(first.output, /destination path.*already exists/)
  assert.match(first.output, /absent\.git/)
  assert.equal(await readFile(path.join(dir, 'valid', 'README.md'), 'utf8'), '# origin\n')
  assert.equal(await readFile(path.join(dir, 'conflict'), 'utf8'), 'existing file')
  const second = await run()
  assert.match(second.output, /Successfully pulled/)
  assert.match(second.output, /Failed: 2/)
} finally {
  await rm(dir, { recursive: true, force: true })
}
