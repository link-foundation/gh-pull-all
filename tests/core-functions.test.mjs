#!/usr/bin/env bun

// Unit tests for core functions using bun test naming convention
import { readThreadOption, validateOptions } from '../cli-options.mjs'
import { StatusDisplay } from '../status-display.mjs'
import { describe, test, expect } from 'bun:test'
import { createTestDir, validateOutput } from './common-test-utils.mjs'

describe('Common Test Utils', () => {
  test('createTestDir creates unique directory names', () => {
    const dir1 = createTestDir('test1')
    const dir2 = createTestDir('test1')

    expect(dir1).toContain('gh-pull-all-test-test1')
    expect(dir2).toContain('gh-pull-all-test-test1')
    expect(dir1).not.toBe(dir2) // Should be unique
  })

  test('validateOutput correctly identifies matching patterns', () => {
    const output = 'This is a test output with version 1.4.0 and --help flag'

    const checks = {
      'version': '1.4.0',
      'help flag': '--help',
      'test word': /test/,
      'missing': 'nonexistent'
    }

    const failures = validateOutput(output, checks)
    expect(failures).toHaveLength(1)
    expect(failures[0]).toContain('Missing: missing')
  })

  test('validateOutput handles regex patterns', () => {
    const output = 'Error #1: Something failed\nError #2: Another issue'

    const checks = {
      'error numbers': /Error #\d+:/g,
      'numeric pattern': /\d+/
    }

    const failures = validateOutput(output, checks)
    expect(failures).toHaveLength(0)
  })
})

describe('CLI argument validation', () => {
  const defaults = { threads: 8, retry: 0 }

  test('accepts a valid organization', () => {
    expect(validateOptions({ ...defaults, org: 'test-org' })).toBe(true)
  })

  test('accepts a valid user', () => {
    expect(validateOptions({ ...defaults, user: 'test-user' })).toBe(true)
  })

  test('allows omitted owners for auto-detection', () => {
    expect(validateOptions(defaults)).toBe(true)
  })

  test('rejects both org and user', () => {
    expect(() => validateOptions({ ...defaults, org: 'test', user: 'test' })).toThrow('You cannot specify both --org and --user')
  })

  test('accepts explicit thread counts', () => {
    for (const args of [['--threads', '4'], ['--threads=4'], ['-j4'], ['-j', '4']]) {
      expect(readThreadOption(args)).toBe(4)
      expect(validateOptions(defaults, readThreadOption(args))).toBe(true)
    }
  })

  test('rejects invalid thread counts', () => {
    expect(() => validateOptions(defaults, readThreadOption(['--threads', '0']))).toThrow('Thread count must be at least 1')
    expect(() => validateOptions(defaults, readThreadOption(['--threads', 'invalid']))).toThrow('Thread count must be a number')
  })

  test('only explicit thread counts conflict with single-thread', () => {
    const single = { ...defaults, 'single-thread': true }
    expect(validateOptions(single)).toBe(true)
    expect(() => validateOptions(single, 4)).toThrow('Cannot specify both --single-thread and --threads')
  })
})

const display = new StatusDisplay()
describe('Terminal Width Handling', () => {
  test('returns message unchanged if under width limit', () => {
    const message = 'Short message'
    expect(display.truncateMessage(message, 80)).toBe(message)
  })

  test('truncates long messages with ellipsis', () => {
    const message = 'This is a very long message that exceeds the terminal width limit'
    const result = display.truncateMessage(message, 20)
    expect(result).toBe('This is a very lo...')
    expect(result).toHaveLength(20)
  })

  test('handles edge case of exact width', () => {
    const message = 'Exact'
    const result = display.truncateMessage(message, 5)
    expect(result).toBe('Exact')
  })
})