import { withSubmoduleSync } from './submodules.mjs'

// Only retry transport failures. A second pull after a failed merge or rebase
// could operate on a checkout that already needs manual recovery.
function fetchProblem(message) {
  if (/not our ref/i.test(message)) return 'Transient remote race (a force-push may have replaced an advertised commit)'
  if (/connection (?:was )?reset|ECONNRESET|early EOF|remote end hung up|connection timed out|HTTP (?:502|503|504)\b/i.test(message)) {
    return 'Transient network failure'
  }
  return null
}

export function explainPullError(error) {
  const message = error.message.trim()
  const transient = fetchProblem(message)
  let advice = 'Inspect git status and pull manually in this checkout.'
  if (transient) {
    advice = `${transient}. Re-run or increase --retry. ${advice}`
  } else if (/untracked.*overwritten/is.test(message)) {
    advice = 'Move the conflicting untracked files aside before pulling again.'
  } else if (/conflict|unmerged|could not apply|automatic merge failed/i.test(message)) {
    advice = 'Merge conflict. Inspect git status and resolve or abort the merge/rebase manually before retrying.'
  } else if (/fast-forward|divergent branches/i.test(message)) {
    advice = 'Branches diverged. Review the history and merge manually or opt into --rebase, -X ours or -X theirs.'
  } else if (/no tracking|no upstream|no such ref was fetched|couldn.t find remote ref/i.test(message)) {
    advice = 'Missing upstream. Check git branch -vv and set a valid upstream with git branch --set-upstream-to.'
  }
  return `${advice} ${message}`
}

export async function retryFetch(operation, { retry = 1, onProgress = () => {} } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation()
    } catch (error) {
      const reason = fetchProblem(error.message)
      if (!reason || attempt >= retry) throw error
      if (process.env.GH_PULL_ALL_DEBUG === '1') console.error(`[gh-pull-all] ${reason}, retry ${attempt + 1}/${retry}`)
      onProgress(`${reason}. Retrying fetch (${attempt + 1}/${retry})...`)
    }
  }
}

export function pullBranch(git, options, ...refs) {
  const flags = options.rebase ? ['--rebase'] : options.strategy
    ? ['--no-rebase', '--ff', '-X', options.strategy]
    : ['--no-rebase', '--ff-only']
  return retryFetch(() => git.raw(['pull', '--no-recurse-submodules', ...flags, ...refs]), options)
}

// Explicit default-branch and fork merges retain their normal merge behavior.
export async function integrateBranch(git, ref, options) {
  const before = await git.revparse(['HEAD'])
  if (options.rebase) {
    await git.raw(['rebase', ref])
  } else {
    const flags = options.strategy ? ['-X', options.strategy] : options.ffOnly ? ['--ff-only'] : []
    await git.merge([...flags, ref])
  }
  return before !== await git.revparse(['HEAD'])
}

export function hasTrackedChanges(status) {
  return status.files.some(file => file.index !== '?' || file.working_dir !== '?')
}

export const dirtyMessage = 'Has uncommitted changes, skipped. Commit or stash them, or use --stash-dirty-worktrees.'

export async function withCleanWorktree(git, options, operation) {
  const status = await git.status()
  if (status.conflicted?.length) throw new Error('Unmerged files in this worktree')
  if (!hasTrackedChanges(status)) return withSubmoduleSync(git, operation)
  if (!options.stashDirtyWorktrees) {
    return { success: true, type: 'uncommitted', message: dirtyMessage }
  }

  // Stash refs are shared by all worktrees. Restore only our own entry,
  // including its staged state, and keep it if Git cannot apply it cleanly.
  const tag = `gh-pull-all-${crypto.randomUUID()}`
  await git.raw(['stash', 'push', '-m', tag])
  const [sha, subject] = (await git.raw(['log', '-1', '--format=%H%n%s', 'refs/stash'])).trim().split('\n')
  if (!subject?.endsWith(tag)) throw new Error(`Cannot identify stash ${tag}. Inspect git stash list.`)
  let result
  let failure
  try {
    result = await withSubmoduleSync(git, operation)
  } catch (error) {
    failure = error
  }
  try {
    await git.raw(['stash', 'apply', '--index', sha])
    if ((await git.revparse(['refs/stash'])).trim() === sha) await git.raw(['stash', 'drop'])
  } catch (error) {
    throw new Error(`${failure?.message || ''} Stash ${sha} retained. Inspect git stash list and git status. ${error.message}`)
  }
  if (failure) throw failure
  return result
}
