#!/usr/bin/env node
import assert from 'node:assert/strict'
import { runWithGitHub } from './common-test-utils.mjs'
import { validateOptions } from '../cli-options.mjs'

// Exercise yargs aliases and live-update switches in the real CLI. Thread
// conflicts and counts are checked end-to-end in test-threading.mjs.
for (const [args, expected] of [
  [['-o', 'test-org', '--threads', '4', '--live-updates'], /Starting test-org organization/],
  [['-u', 'test-user', '-j', '8', '--no-live-updates'], /Starting test-user user/],
]) {
  const result = await runWithGitHub(args, 200)
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stdout, expected)
}
const conflict = await runWithGitHub(['--org', 'test-org', '--user', 'test-user'])
assert.equal(conflict.code, 1)
assert.match(conflict.stderr, /You cannot specify both --org and --user/)
assert.equal(validateOptions({ retry: 0, threads: 8 }), true)
