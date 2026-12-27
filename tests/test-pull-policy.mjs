import assert from 'node:assert/strict'
import { pullWorktree, buildWorktreeStatusMessage } from '../git-worktrees.mjs'
import { retryFetch, withCleanWorktree } from '../pull-policy.mjs'

const worktree = { path: process.cwd(), branch: 'feature' }
async function simulate(errors, options = {}) {
  const attempts = []
  const pull = async args => {
    attempts.push(args)
    if (errors.length) throw new Error(errors.shift())
  }
  const gitFactory = () => ({
    status: async () => ({ files: [] }),
    raw: async args => args[0] === 'pull' ? pull(args) : 'origin/feature',
    pull
  })
  const result = await pullWorktree(worktree, { gitFactory, ...options })
  return { attempts, result }
}

const race = 'remote error: upload-pack: not our ref abc123'
const recovered = await simulate([race])
assert.equal(recovered.attempts.length, 2)
assert.equal(recovered.result.success, true)
assert.ok(recovered.attempts.every(args => args.includes('--ff-only')))
const exhausted = await simulate([race, 'Connection reset by peer', race], { retry: 2 })
assert.equal(exhausted.attempts.length, 3)
assert.equal(exhausted.result.success, false)
assert.match(exhausted.result.message, /force-push.*--retry/)
assert.equal((await simulate([race], { retry: 0 })).attempts.length, 1)
for (const error of ['CONFLICT (content)', 'Authentication failed', 'Not possible to fast-forward']) {
  const failure = await simulate([error])
  assert.equal(failure.attempts.length, 1)
  assert.ok(failure.result.message.includes(error))
}
const main = { type: 'pulled', success: true }
const partial = buildWorktreeStatusMessage(main, [exhausted.result, recovered.result])
assert.equal(partial.status, 'partial')
assert.match(partial.message, /2 of 3 worktrees.*1 failed/)
assert.equal(buildWorktreeStatusMessage({ type: 'uncommitted', success: true }, [exhausted.result]).status, 'partial')
assert.equal(buildWorktreeStatusMessage(exhausted.result, [main]).status, 'failed')

let fetchAttempts = 0
const progress = []
await retryFetch(async () => {
  if (++fetchAttempts === 1) throw new Error('read ECONNRESET')
}, { onProgress: message => progress.push(message) })
assert.equal(fetchAttempts, 2)
assert.match(progress[0], /network.*1\/1/)
const missing = await pullWorktree(worktree, { gitFactory: () => ({ raw: async () => '' }) })
assert.equal(missing.type, 'no_upstream')
assert.match(missing.message, /--set-upstream-to/)

for (const restoreConflict of [false, true]) {
  const commands = []
  const git = {
    status: async () => ({ files: [{ index: 'M', working_dir: ' ' }] }),
    revparse: async () => 'saved',
    raw: async args => {
      commands.push(args)
      if (args[0] === 'log') return `saved\nOn feature: ${commands[0].at(-1)}`
      if (restoreConflict && args[1] === 'apply') throw new Error('conflict')
      return ''
    }
  }
  await assert.rejects(withCleanWorktree(git, { stashDirtyWorktrees: true }, async () => {
    throw new Error('pull failed')
  }), restoreConflict ? /pull failed.*Stash saved retained/ : /pull failed/)
  assert.deepEqual(commands.find(args => args[1] === 'apply'), ['stash', 'apply', '--index', 'saved'])
  assert.equal(commands.some(args => args[1] === 'drop'), !restoreConflict)
}
