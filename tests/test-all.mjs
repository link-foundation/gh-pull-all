#!/usr/bin/env bun

// Master test runner for all gh-pull-all.mjs tests
import { createFakeGhCli, createLocalRemoteRepository, createTestDir } from './common-test-utils.mjs'
import { promises as fs } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { execFileSync } = await import('child_process')

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Colors for console output
const colors = {
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
  reset: '\x1b[0m'
}

const log = (color, message) => console.log(`${colors[color]}${message}${colors.reset}`)

// Test descriptions for enhanced reporting (when available)
const testDescriptions = {
  'test-single-thread.mjs': 'Tests single-thread mode with live updates and append-only behavior',
  'test-multithread-live.mjs': 'Tests multi-thread mode with live in-place updates',
  'test-multithread-no-live.mjs': 'Tests multi-thread mode with append-only final status',
  'test-error-handling.mjs': 'Tests error numbering system and error list display',
  'test-empty-repository.mjs': 'Tests empty repository pull handling and first default branch detection',
  'test-auto-detect.mjs': 'Tests GitHub owner parsing and local repository owner detection',
  'test-auto-mode.mjs': 'Tests default auto mode with local git repositories and directory fallback',
  'test-terminal-width.mjs': 'Tests terminal width handling and message truncation',
  'test-uncommitted-changes.mjs': 'Tests handling of repositories with uncommitted changes',
  'test-integration-fast.mjs': 'Tests core CLI behavior with local mock repositories',
  'test-integration-slow.mjs': 'Tests all functionality together in complex scenarios',
  'test-issue-11-integration.mjs': 'Tests short status errors with full details in the errors section',
  'test-cli-simple.mjs': 'Tests basic CLI functionality and argument parsing',
  'test-file-operations.mjs': 'Tests file system operations and directory handling',
  'test-github-api.mjs': 'Tests GitHub API integration and error handling',
  'test-help.mjs': 'Tests complete --help output and validation bypass behavior',
  'test-parallel.mjs': 'Tests parallel processing functionality',
  'test-terminal-output.mjs': 'Tests terminal output formatting and colors',
  'test-threading.mjs': 'Tests threading and concurrency management',
  'test-sorting.mjs': 'Tests alphabetical sorting of repositories',
  'test-fixed-rendering.mjs': 'Tests fixed terminal rendering functionality',
  'test-terminal-rendering.mjs': 'Tests terminal rendering output and formatting',
  'test-windowed-display.mjs': 'Tests windowed display mode for terminal output',
  'test-version.mjs': 'Tests --version output and fallback behavior without package metadata',
  'test-progress-bar.mjs': 'Tests progress bar functionality and display',
  'test-gh-cli.mjs': 'Tests GitHub CLI integration and fallback behavior',
  'test-concurrent-processing.mjs': 'Tests concurrent repository processing with worker pool pattern',
  'test-changesets.mjs': 'Tests changeset validation and release metadata scripts',
  'test-detect-code-changes.mjs': 'Tests CI change detection for code and non-code commits',
  'test-file-line-limits.mjs': 'Tests CI line-limit warnings and hard failures',
  'test-version-and-commit.mjs': 'Tests release version commit behavior against a local Git remote',
  'test-line-padding.mjs': 'Tests line padding to prevent truncation issues like "Successfully pulledes..."',
  'test-switch-to-default.mjs': 'Tests --switch-to-default functionality for switching repositories to default branch',
  'test-switch-to-default-pull.mjs': 'Tests --switch-to-default fetches before switching and pulls after switching',
  'test-switch-to-default-cli.mjs': 'Tests CLI argument validation and help text for --switch-to-default option',
  'test-pull-changes-to-fork-cli.mjs': 'Tests --pull-changes-to-fork CLI validation and fork upstream synchronization',
  'test-worktrees.mjs': 'Tests git worktree support: pulling, delete safety and --no-worktrees opt-out',
  'test-use-m-loader.mjs': 'Tests robust use-m loading with CDN fallback and clear errors (issue #35)',
  'test-use-m-module-shapes.mjs': 'Tests module-shape interop for every value use-m returns (issue #50)'
}

function getTestDisplayName(filename) {
  // Convert filename to display name
  return filename
    .replace('test-', '')
    .replace('.mjs', '')
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function formatChildOutput(label, output, maxLength = 4000) {
  if (!output) {
    return ''
  }

  const normalizedOutput = output.toString()
  const displayOutput = normalizedOutput.length > maxLength
    ? `${normalizedOutput.slice(0, maxLength)}\n...<truncated>`
    : normalizedOutput

  return `   ${label}:\n${displayOutput}`
}

async function discoverTests() {
  // Find all test files (excluding test-all.mjs)
  const files = await fs.readdir(__dirname)
  const testFilePattern = /^test-.*\.mjs$/

  // Skip slow tests by default (run with --include-slow to include them)
  const slowTests = ['test-integration-slow.mjs', 'test-issue-11-integration.mjs']
  const includeSlowTests = process.argv.includes('--include-slow')

  return files
    .filter(file => {
      if (!testFilePattern.test(file) || file === 'test-all.mjs') {
        return false
      }
      if (!includeSlowTests && slowTests.includes(file)) {
        return false
      }
      return true
    })
    .sort()
}

async function runAllTests() {
  const startTime = Date.now()
  let passedTests = 0
  let failedTests = 0
  const results = []

  log('blue', `${colors.bold}🧪 GH-Pull-All Test Suite${colors.reset}`)

  // Discover all test files
  const selected = process.argv.slice(2).filter(arg => arg.endsWith('.mjs'))
  const testFiles = (await discoverTests()).filter(file => selected.length === 0 || selected.includes(file))
  if (selected.length && testFiles.length !== selected.length) throw new Error('Unknown or excluded test selection')

  if (testFiles.length === 0) {
    throw new Error('No test files found')
  }

  const includeSlowTests = process.argv.includes('--include-slow')
  log('cyan', `Running ${testFiles.length} test suites...`)
  if (!includeSlowTests) {
    log('yellow', '⚡ Running fast tests only (use --include-slow to include slow integration tests)')
  }
  log('cyan', `Found test files: ${testFiles.join(', ')}`)
  log('dim', '─'.repeat(80))

  // Keep the live CLI and Git processes, with local remotes and a stable gh listing.
  const fixture = createTestDir('suite')
  try {
    const { url, seedDir } = await createLocalRemoteRepository(fixture, 'origin')
    const names = ['Spoon-Knife', 'Hello-World', 'api-gateway', 'telegram-bot', 'test-repo-1', 'test-repo-2']
    const repos = names.map(name => ({ name, url, sshUrl: '', isPrivate: false, updatedAt: '2026-01-01' }))
    const { env } = await createFakeGhCli(path.join(fixture, 'bin'), repos)
    const localCliTests = new Set([
      'test-error-handling.mjs', 'test-error-message-display.mjs', 'test-fixed-rendering.mjs',
      'test-integration-slow.mjs', 'test-line-padding.mjs', 'test-multithread-live.mjs',
      'test-multithread-no-live.mjs', 'test-single-thread.mjs', 'test-terminal-width.mjs',
    ])
    for (const testFile of testFiles) {
      const testStartTime = Date.now()
      const displayName = getTestDisplayName(testFile)
      const description = testDescriptions[testFile] || 'Test suite'

      log('cyan', `\n🔍 Running: ${displayName}`)
      log('dim', `   File: ${testFile}`)
      log('dim', `   ${description}`)

      try {
        const args = [path.join(__dirname, testFile)]
        if (['test-merge-result.mjs', 'test-single-repo.mjs'].includes(testFile)) args.push(seedDir)
        const result = execFileSync(process.execPath, args, {
          env: localCliTests.has(testFile) ? env : process.env,
          cwd: __dirname,
          encoding: 'utf8',
          stdio: 'pipe'
        })

        const testDuration = ((Date.now() - testStartTime) / 1000).toFixed(1)
        log('green', `✅ ${displayName} passed (${testDuration}s)`)
        passedTests++

        results.push({
          name: displayName,
          file: testFile,
          status: 'passed',
          duration: testDuration,
          output: result
        })

      } catch (error) {
        const testDuration = ((Date.now() - testStartTime) / 1000).toFixed(1)
        log('red', `❌ ${displayName} failed (${testDuration}s)`)
        log('red', `   Error: ${error.message}`)
        const stdout = formatChildOutput('stdout', error.stdout)
        const stderr = formatChildOutput('stderr', error.stderr)
        if (stdout) log('dim', stdout)
        if (stderr) log('dim', stderr)
        failedTests++

        results.push({
          name: displayName,
          file: testFile,
          status: 'failed',
          duration: testDuration,
          error: error.message,
          output: error.stdout || ''
        })
      }
    }

  } finally {
    await fs.rm(fixture, { recursive: true, force: true })
  }

  // Print final summary
  const totalDuration = ((Date.now() - startTime) / 1000).toFixed(1)

  log('dim', '\n' + '─'.repeat(80))
  log('blue', `\n${colors.bold}📊 Test Suite Summary${colors.reset}`)

  if (passedTests > 0) {
    log('green', `✅ Passed: ${passedTests}/${testFiles.length} tests`)
  }

  if (failedTests > 0) {
    log('red', `❌ Failed: ${failedTests}/${testFiles.length} tests`)

    // List failed tests
    log('red', '\nFailed Tests:')
    results.filter(r => r.status === 'failed').forEach(result => {
      log('red', `  • ${result.name} (${result.file}): ${result.error}`)
    })
  }

  log('blue', `⏱️  Total time: ${totalDuration}s`)

  if (failedTests === 0) {
    log('green', `\n🎉 All tests passed! The gh-pull-all.mjs implementation is working correctly.`)
    if (selected.length) return
    log('magenta', '✨ Features validated across all test suites:')
    log('magenta', '   • Single-thread and multi-thread modes')
    log('magenta', '   • Live updates and append-only display modes')
    log('magenta', '   • Error numbering and error list display')
    log('magenta', '   • Terminal width handling and message truncation')
    log('magenta', '   • Uncommitted changes detection and handling')
    log('magenta', '   • GitHub CLI integration with extended API limits')
    log('magenta', '   • GitHub API error handling and network resilience')
    log('magenta', '   • File operations and directory management')
    log('magenta', '   • CLI argument parsing and validation')
    log('magenta', '   • Parallel processing and threading')
    log('magenta', '   • Terminal output formatting and colors')
    log('magenta', '   • Proper cleanup of cross-platform temporary directories')
  } else {
    log('red', `\n💥 ${failedTests} test(s) failed. Please review and fix the issues.`)
    process.exit(1)
  }
}

// Run all tests
runAllTests().catch(error => {
  log('red', `💥 Test runner failed: ${error.message}`)
  process.exit(1)
})
