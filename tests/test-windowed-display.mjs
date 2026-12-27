#!/usr/bin/env node
import assert from 'node:assert/strict'
import { StatusDisplay } from '../status-display.mjs'

// Render all 50 repositories without building 50 unrelated Git histories.
for (const [height, windowSize] of [[24, 10], [12, 4]]) {
  const display = new StatusDisplay(true, 10)
  display.useInPlaceUpdates = true
  display.terminalHeight = height
  display.terminalWidth = 80
  const names = Array.from({ length: 50 }, (_, i) => 'test-repo-' + String(i + 1).padStart(2, '0'))
  for (const name of names.toReversed()) display.addRepo(name)

  const write = process.stdout.write
  let output
  try {
    process.stdout.write = chunk => { output += chunk; return true }
    for (let start = 0; start < names.length; start += windowSize) {
      output = ''
      display.render()
      const batch = names.slice(start, start + windowSize)
      const current = output.split('\n').filter(line => !line.includes('Successfully pulled')).join('\n')
      assert.deepEqual(current.match(/test-repo-\d+/g) || [], batch)
      for (const name of batch) display.updateRepo(name, 'success', 'Successfully pulled')
    }
    output = ''
    display.render()
    assert.equal(display.completedRepos.length, names.length)
    assert.equal(display.hasActiveRepos(), false)
  } finally {
    process.stdout.write = write
  }
}
