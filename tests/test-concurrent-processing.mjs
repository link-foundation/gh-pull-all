#!/usr/bin/env bun

// Test concurrent repository processing with worker pool pattern
import { getTestUtils, runWithGitHub } from './common-test-utils.mjs'
const { test, assert } = await getTestUtils()

test('concurrent processing should handle multiple threads gracefully', async () => {
  // Test concurrent processing behavior with different thread counts
  const result = await runWithGitHub(['--user', 'nonexistent-test-concurrent-user', '--threads', '4'], 404)

  // Should fail gracefully with API error
  assert.equal(result.code, 1)

  // Should show correct concurrency setting
  assert.match(result.stdout, /Concurrency: 4 threads \(parallel\)/)

  // Should show proper error handling
  assert.match(result.stdout, /User 'nonexistent-test-concurrent-user' not found/)
})

test('concurrent processing with valid user should initialize properly', async () => {
  const result = await runWithGitHub(['--user', 'github', '--threads', '3'], 200)
  assert.equal(result.code, 0)
  assert.match(result.stdout, /Found 0 repositories/)
  assert.match(result.stdout, /Summary:/)
  assert.match(result.stdout, /Starting github user repository sync/)
  assert.match(result.stdout, /Concurrency: 3 threads \(parallel\)/)
})

test('single-thread mode should show sequential configuration', async () => {
  // Test single-thread mode configuration
  const result = await runWithGitHub(['--user', 'nonexistent-sequential-user', '--single-thread'], 404)

  // Should fail gracefully with API error
  assert.equal(result.code, 1)

  // Should show correct concurrency setting
  assert.match(result.stdout, /Concurrency: 1 thread \(sequential\)/)

  // Should show proper error handling
  assert.match(result.stdout, /User 'nonexistent-sequential-user' not found/)
})

test.run()
