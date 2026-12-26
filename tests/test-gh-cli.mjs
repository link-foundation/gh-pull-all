#!/usr/bin/env node

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { getGhToken, getReposFromGhCli, isGhInstalled } from '../github-repositories.mjs'
import { cleanupTestDir, createFakeGhCli, createTestDir } from './common-test-utils.mjs'

const dir = createTestDir('gh-cli')
const originalPath = process.env.PATH
const repo = {
  name: 'test-repo',
  isPrivate: false,
  url: 'https://github.com/test/test-repo',
  sshUrl: 'git@github.com:test/test-repo.git',
  updatedAt: '2024-01-01T00:00:00Z',
  isFork: true,
  parent: { name: 'upstream-repo', owner: { login: 'upstream-owner' } }
}

try {
  process.env.PATH = dir
  assert.equal(await isGhInstalled(), false)
  assert.equal(await getGhToken(), null)
  assert.equal(await getReposFromGhCli('test-org'), null)

  process.env.PATH = originalPath
  const { env } = await createFakeGhCli(dir, [repo])
  process.env.PATH = env.PATH
  process.env.FAKE_GH_ARGS_FILE = path.join(dir, 'args.json')
  assert.equal(await isGhInstalled(), true)
  assert.equal(await getGhToken(), null)
  for (const [org, user] of [['test-org', null], [null, 'test-user']]) {
    assert.deepEqual(await getReposFromGhCli(org, user), [{
      name: repo.name,
      clone_url: repo.url + '.git',
      ssh_url: repo.sshUrl,
      html_url: repo.url,
      updated_at: repo.updatedAt,
      private: false,
      fork: true,
      parent: repo.parent
    }])
    assert.deepEqual(JSON.parse(await readFile(process.env.FAKE_GH_ARGS_FILE, 'utf8')), [
      'repo', 'list', org || user, '--json', 'name,isPrivate,url,sshUrl,updatedAt,isFork,parent', '--limit', '1000'
    ])
  }
} finally {
  process.env.PATH = originalPath
  delete process.env.FAKE_GH_ARGS_FILE
  await cleanupTestDir(dir)
}
console.log('GitHub CLI fallback, arguments and repository mapping passed.')
