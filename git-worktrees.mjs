// Helpers for working with all active git worktrees of a repository.
//
// `git worktree list --porcelain` is the only interface that reports every
// checkout attached to a repository, including linked worktrees stored outside
// the repository directory. Operations that pull data or destroy data must
// consider all of them, not only the main worktree.
// See https://git-scm.com/docs/git-worktree for the porcelain format.
import { explainPullError, pullBranch, withCleanWorktree } from './pull-policy.mjs'
import path from 'path'
import { existsSync } from 'fs'

// Parse the output of `git worktree list --porcelain` into worktree records.
export function parseWorktreeList(output) {
  const entries = []
  let current = null

  const pushCurrent = () => {
    if (current) {
      entries.push(current)
      current = null
    }
  }

  for (const rawLine of String(output || '').split('\n')) {
    const line = rawLine.trim()

    if (line === '') {
      pushCurrent()
      continue
    }

    const separatorIndex = line.indexOf(' ')
    const keyword = separatorIndex === -1 ? line : line.slice(0, separatorIndex)
    const value = separatorIndex === -1 ? '' : line.slice(separatorIndex + 1).trim()

    if (keyword === 'worktree') {
      pushCurrent()
      current = {
        path: value,
        head: null,
        branch: null,
        isBare: false,
        isDetached: false,
        isLocked: false,
        isPrunable: false
      }
      continue
    }

    if (!current) {
      continue
    }

    switch (keyword) {
      case 'HEAD':
        current.head = value
        break
      case 'branch':
        current.branch = value.replace(/^refs\/heads\//, '')
        break
      case 'bare':
        current.isBare = true
        break
      case 'detached':
        current.isDetached = true
        break
      case 'locked':
        current.isLocked = true
        current.lockReason = value || null
        break
      case 'prunable':
        current.isPrunable = true
        current.prunableReason = value || null
        break
      default:
        break
    }
  }

  pushCurrent()

  // Git always lists the main worktree first.
  return entries.map((entry, index) => ({ ...entry, isMain: index === 0 }))
}

// List every worktree attached to the repository handled by `simpleGit`.
export async function listWorktrees(simpleGit) {
  try {
    const output = await simpleGit.raw(['worktree', 'list', '--porcelain'])
    return parseWorktreeList(output)
  } catch (error) {
    // Repositories that are not git repositories (or very old git versions)
    // behave like a single implicit worktree.
    return []
  }
}

// List worktrees other than the main one, skipping bare and pruned entries.
export async function listLinkedWorktrees(simpleGit) {
  const worktrees = await listWorktrees(simpleGit)
  return worktrees.filter(worktree => !worktree.isMain && !worktree.isBare && !worktree.isPrunable)
}

// Keep stale records visible for reporting unless the user requests pruning.
export async function worktreesForPull(git, options) {
  if (options.pruneStaleWorktrees) await git.raw(['worktree', 'prune', '--expire', 'now'])
  return (await listWorktrees(git)).filter(entry => !entry.isMain && !entry.isBare)
}

export function worktreeLabel(worktreePath) {
  return path.basename(worktreePath) || worktreePath
}

export function isPathInside(childPath, parentPath) {
  const relative = path.relative(path.resolve(parentPath), path.resolve(childPath))
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
}

export function worktreeExists(worktree) {
  return existsSync(worktree.path)
}

// Read uncommitted-change state of a single worktree.
export async function getWorktreeStatus(worktree, gitFactory) {
  if (!worktreeExists(worktree)) {
    return { worktree, exists: false, hasUncommittedChanges: false }
  }

  try {
    const status = await gitFactory(worktree.path).status()
    return {
      worktree,
      exists: true,
      hasUncommittedChanges: status.files.length > 0,
      fileCount: status.files.length
    }
  } catch (error) {
    return { worktree, exists: true, hasUncommittedChanges: false, error: error.message }
  }
}

export async function collectWorktreeStatuses(worktrees, gitFactory) {
  const statuses = []
  for (const worktree of worktrees) {
    statuses.push(await getWorktreeStatus(worktree, gitFactory))
  }
  return statuses
}

// Names of worktrees that contain uncommitted changes.
export async function findDirtyWorktrees(worktrees, gitFactory) {
  const statuses = await collectWorktreeStatuses(worktrees, gitFactory)
  return statuses.filter(status => status.hasUncommittedChanges).map(status => status.worktree)
}

export async function getUpstreamBranch(simpleGit) {
  try {
    const upstream = await simpleGit.raw(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'])
    return upstream.trim() || null
  } catch (error) {
    return null
  }
}

// Find the worktree (if any) that currently has `branchName` checked out.
export function findWorktreeForBranch(worktrees, branchName) {
  return worktrees.find(worktree => worktree.branch === branchName) || null
}

// Fetch and pull a single linked worktree.
//
// `pullDefaultIntoCurrent` mirrors the `--pull-from-default` behaviour and is
// applied per worktree when provided.
export async function pullWorktree(worktree, options) {
  const { gitFactory, onProgress = () => {}, pullDefaultIntoCurrent = null } = options
  const label = worktreeLabel(worktree.path)
  const base = { label, path: worktree.path, branch: worktree.branch }

  if (worktree.isPrunable || !worktreeExists(worktree)) {
    return { ...base, success: true, type: 'missing', message: 'Stale or missing, skipped. Check the mount before using --prune-stale-worktrees.' }
  }
  if (worktree.isDetached || !worktree.branch) {
    return { ...base, success: true, type: 'detached', message: 'Detached HEAD, skipped. Check out a branch to pull.' }
  }

  try {
    const simpleGit = gitFactory(worktree.path)
    if (!(await getUpstreamBranch(simpleGit))) {
      return { ...base, success: true, type: 'no_upstream', message: 'Missing upstream, skipped. Check git branch -vv and use git branch --set-upstream-to.' }
    }

    const progress = message => onProgress(`${label}: ${message}`)
    const result = await withCleanWorktree(simpleGit, options, async () => {
      if (pullDefaultIntoCurrent) return pullDefaultIntoCurrent(simpleGit, progress)
      onProgress(`Pulling ${worktree.branch} in worktree ${label}...`)
      await pullBranch(simpleGit, { ...options, onProgress: progress })
      return { success: true, type: 'pulled', message: `Pulled ${worktree.branch}` }
    })
    return { ...base, ...result }
  } catch (error) {
    return { ...base, success: false, type: 'failed', error: error.message, message: `${explainPullError(error)} Use --no-worktrees to skip linked checkouts.` }
  }
}

export async function pullWorktrees(worktrees, options) {
  const results = []
  for (const worktree of worktrees) {
    results.push(await pullWorktree(worktree, options))
  }
  return results
}

const PULLED_TYPES = new Set(['pulled_empty', 'pulled', 'pulled_default', 'merged_from_default', 'up_to_date_with_default'])

export function summarizeWorktreeResults(results) {
  const summary = { total: results.length, pulled: 0, uncommitted: 0, skipped: 0, failed: 0 }

  for (const result of results) {
    if (!result.success) {
      summary.failed++
    } else if (PULLED_TYPES.has(result.type)) {
      summary.pulled++
    } else if (result.type === 'uncommitted') {
      summary.uncommitted++
    } else {
      summary.skipped++
    }
  }

  return summary
}

export function worktreeDetails(results) {
  return results.filter(result => !result.success || !PULLED_TYPES.has(result.type) || result.details?.pushError)
    .map(result => `${result.path} (${result.branch || 'detached'}): ${result.success ? '' : 'failed. '}${result.message}`)
}

function counts(summary) {
  const skipped = summary.skipped + summary.uncommitted
  return (summary.failed ? `, ${summary.failed} failed` : '') + (skipped ? `, ${skipped} skipped` : '')
}

export async function pullRemainingWorktrees(worktrees, options) {
  const results = await pullWorktrees(worktrees, options)
  const summary = summarizeWorktreeResults(results)
  return {
    results,
    status: summary.failed ? 'partial' : 'success',
    details: worktreeDetails(results),
    suffix: summary.total ? ` (${summary.pulled} of ${summary.total} linked worktrees pulled${counts(summary)})` : ''
  }
}

export function buildWorktreeStatusMessage(mainResult, linkedResults) {
  const summary = summarizeWorktreeResults([mainResult, ...linkedResults])
  const message = `${summary.pulled} of ${summary.total} worktrees${counts(summary)}`
  if (!mainResult.success) {
    return { status: 'failed', type: 'pull', message: `Pulled ${message}. Main worktree: ${mainResult.message || mainResult.error}` }
  }
  if (summary.failed) return { status: 'partial', type: 'partial', message: `Pulled ${message}` }
  if (!summary.pulled) {
    const status = summary.uncommitted ? 'uncommitted' : 'skipped'
    return { status, type: status, message: `Pulled ${message}` }
  }
  return { status: 'success', type: 'pulled', message: `Successfully pulled ${message}` }
}
