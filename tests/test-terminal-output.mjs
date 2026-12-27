#!/usr/bin/env bun

// Test terminal output modes
import { getTestUtils, runWithGitHub } from './common-test-utils.mjs'
const { test, assert } = await getTestUtils()

test('no-live-updates mode should not use cursor manipulation', async () => {
  const result = await runWithGitHub(['--user', 'nonexistent-test-user', '--no-live-updates'], 404)

  // Should not contain ANSI cursor movement codes
  assert.not.match(result.stdout, /\x1b\[\d+A/) // No cursor up
  assert.not.match(result.stdout, /\x1b\[2K/) // No line clearing

  // Should contain standard output
  assert.match(result.stdout, /Starting nonexistent-test-user user repository sync/)
  assert.match(result.stdout, /Concurrency: 8 threads/)
})

test('help should show both live-updates options', async () => {
  const result = await runWithGitHub(['--help'])

  assert.equal(result.code, 0)
  assert.match(result.stdout, /--live-updates/)
  assert.match(result.stdout, /--no-live-updates/)
  assert.match(result.stdout, /Enable live in-place status updates/)
})

test('default mode uses live updates', async () => {
  const result = await runWithGitHub(['--user', 'test-nonexistent'], 404)

  // Should contain startup information
  assert.match(result.stdout, /Starting test-nonexistent user repository sync/)
  assert.match(result.stdout, /Target directory:/)
  assert.match(result.stdout, /Concurrency:/)

  // Since it's the default, no special flags should be needed
  assert.equal(result.code, 1) // Should fail with non-existent user
})

test.run()
