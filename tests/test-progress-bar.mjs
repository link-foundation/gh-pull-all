#!/usr/bin/env node
import { stripVTControlCharacters } from 'node:util'
import { StatusDisplay } from '../status-display.mjs'
import { getTestUtils } from './common-test-utils.mjs'
const { test, assert } = await getTestUtils()

test('progress bar with all pending', () => {
  const display = new StatusDisplay()
  display.addRepo('repo1', 'pending')
  display.addRepo('repo2', 'pending')
  display.addRepo('repo3', 'pending')
  
  const progressBar = stripVTControlCharacters(display.createProgressBar())
  assert.match(progressBar, /\[░+\]/)
  assert.match(progressBar, /0\/3 \(0%\)/)
})

test('progress bar with mixed statuses', () => {
  const display = new StatusDisplay()
  display.addRepo('repo1', 'success')
  display.addRepo('repo2', 'failed')
  display.addRepo('repo3', 'pending')
  display.addRepo('repo4', 'pulling')
  display.addRepo('repo5', 'success')
  
  const progressBar = stripVTControlCharacters(display.createProgressBar())
  assert.match(progressBar, /3\/5 \(60%\)/)
  assert.match(progressBar, /1 errors/)
})

test('progress bar with all completed', () => {
  const display = new StatusDisplay()
  display.addRepo('repo1', 'success')
  display.addRepo('repo2', 'success')
  display.addRepo('repo3', 'success')
  
  const progressBar = stripVTControlCharacters(display.createProgressBar())
  assert.match(progressBar, /\[█+\]/)
  assert.match(progressBar, /3\/3 \(100%\)/)
})

test('progress bar handles empty repos', () => {
  const display = new StatusDisplay()
  const progressBar = stripVTControlCharacters(display.createProgressBar())
  assert.equal(progressBar, '')
})

test('progress bar respects terminal width', () => {
  const display = new StatusDisplay()
  display.terminalWidth = 60 // Smaller terminal
  
  for (let i = 0; i < 10; i++) {
    display.addRepo(`repo${i}`, 'success')
  }
  
  const progressBar = stripVTControlCharacters(display.createProgressBar())
  // Bar width should be max 20 chars (60 - 40)
  const barMatch = progressBar.match(/\[([█░]+)\]/)
  assert.ok(barMatch)
  assert.ok(barMatch[1].length <= 20)
})

test('progress bar groups uncommitted with skipped', () => {
  const display = new StatusDisplay()
  display.addRepo('repo1', 'uncommitted')
  display.addRepo('repo2', 'skipped')
  display.addRepo('repo3', 'pending')
  
  const progressBar = stripVTControlCharacters(display.createProgressBar())
  assert.match(progressBar, /2\/3 \(67%\)/)
})

test('completed progress includes partial results at narrow widths', () => {
  const display = new StatusDisplay()
  display.terminalWidth = 32
  for (const status of ['partial', 'skipped', 'failed']) display.addRepo(status, status)
  const progressBar = stripVTControlCharacters(display.createProgressBar())
  assert.match(progressBar, /3\/3 \(100%\)/)
  assert.match(progressBar, /1 errors/)
})

test.run()
