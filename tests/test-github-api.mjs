#!/usr/bin/env node
import assert from 'node:assert/strict'
import { getOrganizationRepos, getUserRepos } from '../github-repositories.mjs'

const repo = {
  name: 'example', private: false, fork: false,
  html_url: 'https://github.com/test/example', updated_at: '2026-01-01',
  clone_url: 'https://github.com/test/example.git', ssh_url: 'git@github.com:test/example.git'
}
for (const [list, method, key] of [
  [getOrganizationRepos, 'listForOrg', 'org'],
  [getUserRepos, 'listForUser', 'username']
]) {
  const messages = []
  const log = (_, message) => messages.push(message)
  class Octokit {
    rest = { repos: { [method]: async options => {
      if (options[key] === 'missing') throw Object.assign(new Error('missing'), { status: 404 })
      assert.equal(options[key], 'test')
      return { data: [repo] }
    } } }
  }
  assert.deepEqual(await list('test', '', Octokit, log), [{ ...repo, parent: null }])
  const exit = process.exit
  try {
    process.exit = code => { throw new Error(`exit ${code}`) }
    await assert.rejects(list('missing', '', Octokit, log), /exit 1/)
    assert.match(messages.join('\n'), /'missing' not found/)
  } finally {
    process.exit = exit
  }
}
