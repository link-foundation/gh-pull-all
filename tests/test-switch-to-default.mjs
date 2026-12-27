#!/usr/bin/env sh
':' //# ; exec "$(command -v bun || command -v node)" "$0" "$@"

// Test script for --switch-to-default functionality
// Download use-m dynamically
import { loadUseM, getNamedExport } from '../load-use-m.mjs'
const { use } = await loadUseM()

// Import dependencies
const git = getNamedExport(await use('simple-git@3.28.0'), 'simpleGit', { name: 'simple-git', type: 'function' })
import { promises as fs } from 'fs'
const path = await import('path')
import assert from 'node:assert/strict'
import { createFakeGhCli, createTestDir, runGhPullAll } from './common-test-utils.mjs'

// Colors for console output
const colors = {
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
  reset: '\x1b[0m'
}

const log = (color, message) => console.log(`${colors[color]}${message}${colors.reset}`)

async function createTestRepo(repoName, tempDir, initialBranch = 'main', currentBranch = 'feature') {
  const repoPath = path.join(tempDir, repoName)
  await fs.mkdir(repoPath, { recursive: true })
  
  const simpleGit = git(repoPath)
  
  // Initialize repository
  await simpleGit.init()
  await simpleGit.addConfig('user.name', 'Test User')
  await simpleGit.addConfig('user.email', 'test@example.com')
  
  // Create initial commit on main/master branch
  await fs.writeFile(path.join(repoPath, 'README.md'), `# ${repoName}\nTest repository`)
  await simpleGit.add('.')
  await simpleGit.commit('Initial commit')
  
  // Rename to the requested default branch regardless of the host Git default.
  await simpleGit.branch(['-M', initialBranch])
  
  // Create and switch to feature branch if requested
  if (currentBranch !== initialBranch) {
    await simpleGit.checkoutBranch(currentBranch, initialBranch)
    
    // Add some content to feature branch
    await fs.writeFile(path.join(repoPath, 'feature.txt'), 'Feature content')
    await simpleGit.add('.')
    await simpleGit.commit('Add feature')
  }
  
  // Add fake remote origin
  const remoteDir = path.join(tempDir, `${repoName}.git`)
  await simpleGit.clone(repoPath, remoteDir, ['--bare'])
  await simpleGit.addRemote('origin', remoteDir)
  
  // Set remote HEAD to point to initial branch
  const remoteGit = git(remoteDir)
  await remoteGit.raw(['symbolic-ref', 'HEAD', `refs/heads/${initialBranch}`])
  
  return { repoPath, currentBranch, initialBranch }
}

async function testSwitchToDefault() {
  const testDir = createTestDir('switch')
  
  try {
    // Clean up any existing test directory
    await fs.rm(testDir, { recursive: true, force: true })
    await fs.mkdir(testDir, { recursive: true })
    
    log('blue', '🧪 Testing switch-to-default functionality...')
    
    // Test 1: Repository on feature branch, should switch to main
    log('cyan', '\n📋 Test 1: Switch from feature branch to main')
    const repo1 = await createTestRepo('test-repo-1', testDir, 'main', 'feature')
    
    // Test 2: Repository already on default branch (main)
    log('cyan', '📋 Test 2: Already on default branch (main)')
    const repo2 = await createTestRepo('test-repo-2', testDir, 'main', 'main')
    
    // Test 3: Repository with master as default branch
    log('cyan', '📋 Test 3: Switch from feature branch to master')
    const repo3 = await createTestRepo('test-repo-3', testDir, 'master', 'feature')
    
    // Test 4: Repository with uncommitted changes (should be skipped)
    log('cyan', '📋 Test 4: Repository with uncommitted changes')
    const repo4 = await createTestRepo('test-repo-4', testDir, 'main', 'feature')
    await fs.writeFile(path.join(repo4.repoPath, 'README.md'), 'Uncommitted content')
    await fs.writeFile(path.join(repo1.repoPath, 'untracked.txt'), 'Keep this file')
    
    // Run the main script with --switch-to-default on the test directory
    log('cyan', '\n🚀 Running gh-pull-all with --switch-to-default...')
    
    const repos = [repo1, repo2, repo3, repo4].map(({ repoPath }) => ({
      name: path.basename(repoPath), url: repoPath, isPrivate: false
    }))
    const { env } = await createFakeGhCli(path.join(testDir, 'bin'), repos)
    const { output } = await runGhPullAll(['--org', 'test', '--switch-to-default'], { cwd: testDir, env })
    assert.match(output, /uncommitted changes/)
    assert.doesNotMatch(output, /Failed:/)
    assert.equal(await fs.readFile(path.join(repo4.repoPath, 'README.md'), 'utf8'), 'Uncommitted content')
    assert.equal(await fs.readFile(path.join(repo1.repoPath, 'untracked.txt'), 'utf8'), 'Keep this file')

    // Verify final states
    log('cyan', '\n📊 Final verification:')
    
    const finalBranch1 = await git(repo1.repoPath).revparse(['--abbrev-ref', 'HEAD'])
    const finalBranch2 = await git(repo2.repoPath).revparse(['--abbrev-ref', 'HEAD'])
    const finalBranch3 = await git(repo3.repoPath).revparse(['--abbrev-ref', 'HEAD'])
    const finalBranch4 = await git(repo4.repoPath).revparse(['--abbrev-ref', 'HEAD'])
    
    log('blue', `Repo 1 final branch: ${finalBranch1.trim()} (expected: main)`)
    log('blue', `Repo 2 final branch: ${finalBranch2.trim()} (expected: main)`)
    log('blue', `Repo 3 final branch: ${finalBranch3.trim()} (expected: master)`)
    log('blue', `Repo 4 final branch: ${finalBranch4.trim()} (expected: feature - unchanged due to uncommitted changes)`)
    
    // Validate results
    const assertions = [
      { condition: finalBranch1.trim() === 'main', message: 'Repo 1 should be on main branch' },
      { condition: finalBranch2.trim() === 'main', message: 'Repo 2 should remain on main branch' },
      { condition: finalBranch3.trim() === 'master', message: 'Repo 3 should be on master branch' },
      { condition: finalBranch4.trim() === 'feature', message: 'Repo 4 should remain on feature branch due to uncommitted changes' }
    ]
    
    let allPassed = true
    for (const assertion of assertions) {
      if (assertion.condition) {
        log('green', `✅ ${assertion.message}`)
      } else {
        log('red', `❌ ${assertion.message}`)
        allPassed = false
      }
    }
    
    if (allPassed) {
      log('green', '\n🎉 All switch-to-default tests passed!')
    } else {
      log('red', '\n💥 Some tests failed!')
      process.exit(1)
    }
    
  } catch (error) {
    log('red', `💥 Test failed: ${error.message}`)
    console.error(error)
    process.exit(1)
  } finally {
    // Clean up test directory
    try {
      await fs.rm(testDir, { recursive: true, force: true })
    } catch (cleanupError) {
      log('yellow', `⚠️  Failed to clean up test directory: ${cleanupError.message}`)
    }
  }
}

// Run the test
testSwitchToDefault()
