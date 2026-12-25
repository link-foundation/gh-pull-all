#!/usr/bin/env node
import assert from 'node:assert/strict'
import { TerminalSimulator } from '../demos/terminal-simulator.mjs'
import { StatusDisplay } from '../status-display.mjs'

// Capture the production renderer rather than a copy of the old algorithm.
for (const [height, width, count] of [[10, 80, 30], [24, 80, 20], [50, 120, 100]]) {
  const terminal = new TerminalSimulator({ height, width })
  const display = new StatusDisplay(true, 8)
  display.terminalHeight = height
  display.terminalWidth = width
  display.isInteractive = display.useInPlaceUpdates = true
  const names = Array.from({ length: count }, (_, i) => 'test-repo-' + String(i).padStart(3, '0'))
  const write = process.stdout.write
  try {
    process.stdout.write = chunk => { terminal.write(String(chunk)); return true }
    for (const name of names) display.addRepo(name)
    for (let start = 0; start < count; start += 8) {
      const batch = names.slice(start, start + 8)
      for (const name of batch) display.updateRepo(name, 'cloning', 'Starting clone')
      display.render()
      for (const name of batch) display.updateRepo(name, 'success', 'Successfully cloned')
      display.render()
    }
    display.printSummary()
  } finally {
    process.stdout.write = write
  }
  const lines = terminal.getFullBuffer()
  for (const name of names) {
    const occurrences = lines.filter(line => line.includes(name))
    assert.ok(occurrences.length > 0 && occurrences.length <= 10,
      `${width}x${height}: ${name} appeared ${occurrences.length} times`)
  }
  assert.match(lines.join('\n'), /Summary/)
}
console.log('Terminal rendering passed for three terminal sizes.')
