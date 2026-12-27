#!/usr/bin/env bun

// Test thread configuration functionality
import { getTestUtils, runWithGitHub } from './common-test-utils.mjs'
const { test, assert } = await getTestUtils()

test('should show single-thread concurrency', async () => {
  const result = await runWithGitHub(['--user', 'nonexistent-test-user', '--single-thread'], 404)

  assert.equal(result.code, 1)
  assert.match(result.stdout, /Concurrency: 1 thread \(sequential\)/)
})

test('should show custom thread count', async () => {
  const result = await runWithGitHub(['--user', 'nonexistent-test-user', '--threads', '5'], 404)

  assert.equal(result.code, 1)
  assert.match(result.stdout, /Concurrency: 5 threads \(parallel\)/)
})

test('should support -j alias for threads', async () => {
  const result = await runWithGitHub(['--user', 'nonexistent-test-user', '-j', '7'], 404)

  assert.equal(result.code, 1)
  assert.match(result.stdout, /Concurrency: 7 threads \(parallel\)/)
})

test('should reject thread count less than 1', async () => {
  const result = await runWithGitHub(['--user', 'test', '--threads', '0'])
  assert.equal(result.code, 1)
  assert.match(result.stdout + result.stderr, /Thread count must be at least 1/)
})

test('should reject conflicting single-thread and threads options', async () => {
  const result = await runWithGitHub(['--user', 'test', '--single-thread', '--threads', '5'])
  assert.equal(result.code, 1)
  assert.match(result.stdout + result.stderr, /Cannot specify both --single-thread and --threads/)
})

test('should default to 8 threads when no option specified', async () => {
  const result = await runWithGitHub(['--user', 'nonexistent-test-user'], 404)

  assert.equal(result.code, 1)
  assert.match(result.stdout, /Concurrency: 8 threads \(parallel\)/)
})

test('should show help with new threading options', async () => {
  const result = await runWithGitHub(['--help'])

  assert.equal(result.code, 0)
  assert.match(result.stdout, /--threads/)
  assert.match(result.stdout, /--single-thread/)
  assert.match(result.stdout, /-j, --threads/)
  assert.match(result.stdout, /Number of concurrent operations/)
  assert.match(result.stdout, /Run operations sequentially/)
})

test.run()
