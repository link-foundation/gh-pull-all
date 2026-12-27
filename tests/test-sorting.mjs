#!/usr/bin/env node
import assert from 'node:assert/strict'
import path from 'node:path'
import { rm } from 'node:fs/promises'
import { createFakeGhCli, createTestDir, runGhPullAll } from './common-test-utils.mjs'

const dir = createTestDir('sorting')
try {
  // Private entries without a token produce one status each without cloning.
  const names = ['zebra-repo', 'alpha-repo', 'middle-repo', 'beta-repo']
  const { env } = await createFakeGhCli(path.join(dir, 'bin'), names.map(name => ({ name, isPrivate: true })))
  const { output } = await runGhPullAll(['--user', 'test', '--single-thread'], { cwd: dir, env })
  assert.deepEqual(output.match(/(?:zebra|alpha|middle|beta)-repo/g),
    ['alpha-repo', 'beta-repo', 'middle-repo', 'zebra-repo'])
} finally {
  await rm(dir, { recursive: true, force: true })
}
