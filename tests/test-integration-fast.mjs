#!/usr/bin/env node

import assert from 'node:assert/strict'
import path from 'node:path'
import { readFile, writeFile } from 'node:fs/promises'
import {
  createTestDir, cleanupTestDir, createFakeGhCli, createLocalRemoteRepository, runGhPullAll
} from './common-test-utils.mjs'

const dir = createTestDir('integration-fast')
const originalPath = process.env.PATH
const originalWidth = process.env.COLUMNS
try {
  const { url } = await createLocalRemoteRepository(dir, 'remote')
  const repos = ['repo1', 'repo2', 'repo3', 'error-repo'].map(name => ({
    name, url, sshUrl: '', isPrivate: false, updatedAt: '2026-01-01'
  }))
  const { env } = await createFakeGhCli(path.join(dir, 'bin'), repos)
  process.env.PATH = env.PATH
  const run = (args, expectError = false) => runGhPullAll(args, { cwd: dir, expectError })
  const help = await run(['--help'])
  assert.match(help.output, /--help/)
  assert.match(help.output, /--version/)
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url)))
  assert.ok((await run(['--version'])).output.includes(manifest.version))
  const missing = await run([], true)
  assert.equal(missing.success, false)
  assert.match(missing.output, /No valid GitHub user or organization was provided/)
  assert.match(missing.output, /Use --user <name> or --org <name>/)
  const conflict = await run(['--org', 'test', '--user', 'test'], true)
  assert.equal(conflict.success, false)
  assert.match(conflict.output, /Usage:/)

  await writeFile(path.join(dir, 'error-repo'), 'conflict')
  const args = ['--user', 'test', '--dir', dir, '--single-thread', '--no-live-updates']
  const first = await run(args, true)
  assert.match(first.output, /destination path.*already exists/)
  for (const name of ['repo1', 'repo2', 'repo3']) {
    assert.equal(await readFile(path.join(dir, name, 'README.md'), 'utf8'), '# remote\n')
  }
  const dirtyFile = path.join(dir, 'repo2', 'README.md')
  await writeFile(dirtyFile, 'local edits')
  process.env.COLUMNS = '40'
  const narrow = await run(args, true)
  assert.match(narrow.output, /Error #1/)
  assert.match(narrow.output, /uncommitted/i)
  assert.equal(await readFile(dirtyFile, 'utf8'), 'local edits')
  console.log('CLI arguments, local clones, conflicts and uncommitted changes passed.')
} finally {
  process.env.PATH = originalPath
  if (originalWidth === undefined) delete process.env.COLUMNS
  else process.env.COLUMNS = originalWidth
  await cleanupTestDir(dir)
}
