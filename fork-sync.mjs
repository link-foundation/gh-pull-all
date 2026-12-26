import { retryFetch, pullBranch, integrateBranch, hasTrackedChanges, explainPullError, withCleanWorktree } from './pull-policy.mjs'
import path from 'path'

import {
  findWorktreeForBranch,
  worktreesForPull,
  pullRemainingWorktrees,
  worktreeExists
} from './git-worktrees.mjs'

function getParentOwnerLogin(parent) {
  return parent?.owner?.login || parent?.owner?.name || null
}

export function normalizeForkParent(parent) {
  if (!parent) {
    return null
  }

  const ownerLogin = getParentOwnerLogin(parent)
  const fullName = parent.full_name || parent.fullName || (
    ownerLogin && parent.name ? `${ownerLogin}/${parent.name}` : null
  )

  if (!fullName) {
    return null
  }

  const name = parent.name || fullName.split('/').pop()
  return {
    name,
    fullName,
    cloneUrl: parent.clone_url || parent.cloneUrl || `https://github.com/${fullName}.git`,
    sshUrl: parent.ssh_url || parent.sshUrl || `git@github.com:${fullName}.git`,
    defaultBranch: parent.default_branch || parent.defaultBranch || null
  }
}

function getUpstreamUrl(parentInfo, useSsh) {
  return useSsh && parentInfo.sshUrl ? parentInfo.sshUrl : parentInfo.cloneUrl
}

async function getCurrentBranchName(simpleGit) {
  try {
    return (await simpleGit.revparse(['--abbrev-ref', 'HEAD'])).trim()
  } catch {
    return (await simpleGit.raw(['symbolic-ref', '--short', 'HEAD'])).trim()
  }
}

async function getRemoteBranchNames(simpleGit, remoteName) {
  const branches = await simpleGit.branch(['-r'])
  const prefix = `${remoteName}/`
  return Array.from(new Set(branches.all
    .map(branch => branch.trim())
    .filter(branch => branch.startsWith(prefix) && !branch.includes('HEAD ->'))
    .map(branch => branch.slice(prefix.length))))
}

async function ensureUpstreamRemote(simpleGit, upstreamUrl) {
  const remotes = await simpleGit.getRemotes(true)
  const upstreamRemote = remotes.find(remote => remote.name === 'upstream')

  if (upstreamRemote) {
    await simpleGit.raw(['remote', 'set-url', 'upstream', upstreamUrl])
  } else {
    await simpleGit.addRemote('upstream', upstreamUrl)
  }
}

export async function getDefaultBranchFromRemote(simpleGit, remoteName, preferredBranch = null) {
  const remoteBranches = await getRemoteBranchNames(simpleGit, remoteName)

  if (preferredBranch && remoteBranches.includes(preferredBranch)) {
    return preferredBranch
  }

  for (const shouldSetHead of [false, true]) {
    try {
      if (shouldSetHead) {
        await simpleGit.raw(['remote', 'set-head', remoteName, '--auto'])
      }
      const remoteHead = await simpleGit.raw(['symbolic-ref', `refs/remotes/${remoteName}/HEAD`])
      const defaultBranch = remoteHead.trim().replace(`refs/remotes/${remoteName}/`, '')
      if (defaultBranch && remoteBranches.includes(defaultBranch)) {
        return defaultBranch
      }
    } catch {
      // Continue through deterministic fallbacks below.
    }
  }

  if (remoteBranches.includes('main')) {
    return 'main'
  }

  if (remoteBranches.includes('master')) {
    return 'master'
  }

  return remoteBranches[0] || preferredBranch || 'main'
}

async function checkoutForkBranch(simpleGit, branchName, originBranches) {
  const currentBranchName = await getCurrentBranchName(simpleGit)
  if (currentBranchName === branchName) {
    return
  }

  try {
    await simpleGit.checkout(branchName)
    return
  } catch {
    const startPoint = originBranches.includes(branchName)
      ? `origin/${branchName}`
      : `upstream/${branchName}`
    await simpleGit.checkoutBranch(branchName, startPoint)
  }
}

export async function syncForkWithUpstream(repo, targetDir, options) {
  const { useSsh = false, statusDisplay, gitFactory, includeWorktrees = true, pullOptions = {} } = options
  const repoName = repo.name
  const parentInfo = normalizeForkParent(repo.parent)

  if (!repo.fork || !parentInfo) {
    statusDisplay.updateRepo(repoName, 'skipped', repo.fork ? 'Fork parent unavailable' : 'Not a fork')
    return { success: true, type: repo.fork ? 'missing_parent' : 'not_fork' }
  }

  try {
    statusDisplay.updateRepo(repoName, 'checking', 'Checking fork status...')
    const repoPath = path.join(targetDir, repoName)
    const simpleGit = gitFactory(repoPath)

    const status = await simpleGit.status()
    if (hasTrackedChanges(status) && !pullOptions.stashDirtyWorktrees) {
      statusDisplay.updateRepo(repoName, 'uncommitted', 'Has uncommitted changes, skipped. Commit or stash before syncing, or use --stash-dirty-worktrees for in-place pulls.')
      return { success: true, type: 'uncommitted' }
    }

    statusDisplay.updateRepo(repoName, 'pulling', 'Setting up upstream remote...')
    await ensureUpstreamRemote(simpleGit, getUpstreamUrl(parentInfo, useSsh))

    statusDisplay.updateRepo(repoName, 'pulling', 'Fetching fork and upstream branches...')
    const onProgress = message => statusDisplay.updateRepo(repoName, 'pulling', message)
    const policy = { ...pullOptions, onProgress, gitFactory }
    await retryFetch(() => simpleGit.fetch(['origin']), policy)
    await retryFetch(() => simpleGit.fetch(['upstream']), policy)

    const originBranches = await getRemoteBranchNames(simpleGit, 'origin')
    const upstreamBranch = await getDefaultBranchFromRemote(
      simpleGit,
      'upstream',
      parentInfo.defaultBranch
    )
    const upstreamBranches = await getRemoteBranchNames(simpleGit, 'upstream')

    if (!upstreamBranches.includes(upstreamBranch)) {
      statusDisplay.updateRepo(repoName, 'failed', 'No upstream default branch found')
      return { success: false, type: 'no_upstream_branch' }
    }

    // Git refuses to check out a branch held by another worktree, so the sync
    // runs inside the worktree that already has the upstream branch.
    const linkedWorktrees = includeWorktrees ? await worktreesForPull(simpleGit, policy) : []
    const branchWorktree = findWorktreeForBranch(linkedWorktrees, upstreamBranch)
    if (branchWorktree && (branchWorktree.isPrunable || !worktreeExists(branchWorktree))) {
      statusDisplay.updateRepo(repoName, 'skipped', 'Upstream branch worktree unavailable', [
        `${branchWorktree.path}: Check the mount before using --prune-stale-worktrees.`
      ])
      return { success: true, type: 'missing' }
    }
    const syncGit = branchWorktree ? gitFactory(branchWorktree.path) : simpleGit
    if (!branchWorktree && hasTrackedChanges(status) && await getCurrentBranchName(syncGit) !== upstreamBranch) {
      statusDisplay.updateRepo(repoName, 'uncommitted', 'Commit or stash changes before switching branches.')
      return { success: true, type: 'uncommitted' }
    }

    const result = await withCleanWorktree(syncGit, policy, async () => {
      onProgress(`Checking out ${upstreamBranch}...`)
      await checkoutForkBranch(syncGit, upstreamBranch, originBranches)
      const hasOrigin = originBranches.includes(upstreamBranch)
      if (hasOrigin) {
        onProgress(`Pulling origin/${upstreamBranch}...`)
        await pullBranch(syncGit, policy, 'origin', upstreamBranch)
      }

      onProgress(`Integrating upstream/${upstreamBranch}...`)
      const changed = await integrateBranch(syncGit, `upstream/${upstreamBranch}`, policy)
      if (!changed && hasOrigin) {
        return { type: 'up_to_date_with_upstream', message: `Already up to date with upstream/${upstreamBranch}` }
      }
      onProgress('Pushing synchronized changes...')
      await syncGit.push('origin', upstreamBranch)
      return { type: 'synced_with_upstream', message: `Successfully synced fork with upstream/${upstreamBranch}` }
    })
    if (result.type === 'uncommitted') {
      statusDisplay.updateRepo(repoName, 'uncommitted', `${branchWorktree?.path || repoPath}: ${result.message}`)
      return result
    }
    const linked = await pullRemainingWorktrees(linkedWorktrees.filter(entry => entry !== branchWorktree), policy)
    statusDisplay.updateRepo(repoName, linked.status, result.message + linked.suffix, linked.details)
    return {
      success: true,
      type: result.type,
      details: { upstream: parentInfo.fullName, branch: upstreamBranch },
      worktrees: linked.results
    }
  } catch (error) {
    const message = /conflict|automatic merge failed/i.test(error.message)
      ? `Merge conflict with upstream: ${explainPullError(error)}`
      : `Sync failed: ${explainPullError(error)}`
    statusDisplay.updateRepo(repoName, 'failed', message)
    return { success: false, type: 'fork_sync', error: error.message }
  }
}
