#!/usr/bin/env bun

// Test parallel processing functionality
import { getTestUtils, runWithGitHub } from './common-test-utils.mjs'
const { test, assert } = await getTestUtils()

test('parallel processing should handle invalid user gracefully', async () => {
  const result = await runWithGitHub(['--user', 'nonexistent-parallel-test-user'], 404)

  assert.equal(result.code, 1)
  assert.match(result.stdout, /User 'nonexistent-parallel-test-user' not found/)
  assert.not.match(result.stderr, /gh-pull-all:github/)
})

test('a rate limit must not look like a missing user', async () => {
  const result = await runWithGitHub(['--user', 'nonexistent-parallel-test-user'], 403, true)
  assert.equal(result.code, 1)
  assert.match(result.stdout, /API rate limit exceeded/)
  assert.not.match(result.stdout, /not found/)
  assert.match(result.stderr, /gh-pull-all:github.*HTTP 403/)
})

test('parallel processing should initialize status display', async () => {
  const result = await runWithGitHub(['--user', 'github'], 200)
  assert.equal(result.code, 0)
  assert.match(result.stdout, /Found 0 repositories/)
  assert.match(result.stdout, /Summary:/)
  assert.match(result.stdout, /Starting github user repository sync/)
  assert.match(result.stdout, /Concurrency: 8 threads \(parallel\)/)
})

test('parallel script should show improved output format', async () => {
  // Test that the script uses the new parallel format by checking for specific output patterns
  const result = await runWithGitHub(['--user', 'nonexistent-test-user'], 404)

  // Should fail gracefully with our new error handling
  assert.equal(result.code, 1)
  assert.match(result.stdout, /Starting nonexistent-test-user user repository sync/)
})

test.run()
