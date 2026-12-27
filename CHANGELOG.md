# gh-pull-all

## 1.7.0

### Minor Changes

- Update clean initialized submodules, including nested checkouts, when a pull changes their pinned commits. Report unsafe or failed updates with recovery guidance.

  Preserve the installed CLI entry point and verify npm publication through registry propagation delays before completing the GitHub release.

  Prefer npm trusted publishing over a stale bootstrap token and keep test results independent of release credentials and live GitHub account lookups.

  Retry transient fetch errors, report partial worktree updates, and add explicit pull, stash and prune options. Ordinary pulls now require a fast-forward by default and tolerate unrelated untracked files.

## 1.6.1

### Patch Changes

- f3932ff: Fix `TypeError: yargs is not a function` on every run. use-m 8.16.3 started returning the yargs function itself instead of a `{ default }` namespace, so `const { default: yargs } = await use(...)` became `undefined`. Modules loaded through use-m are now unwrapped with shape-agnostic helpers (`getDefaultExport`/`getNamedExport`) that work with every use-m release, `simple-git` is loaded through its named `simpleGit` export (compatible with simple-git 3.x and 4.x), `GH_PULL_ALL_USE_M_URL` can pin the use-m source, and `GH_PULL_ALL_DEBUG=1` traces which use-m was loaded and the shape of each module.

## 1.6.0

### Minor Changes

- a577b12: Support all active git worktrees. Fetch and pull every linked worktree in addition to the main one, run `--switch-to-default` and `--pull-changes-to-fork` in the worktree that holds the target branch, and check uncommitted changes in all worktrees before `--delete` removes a repository. Use `--no-worktrees` to restrict operations to the main worktree.

## 1.5.0

### Minor Changes

- Show concise error numbers in repository status lines while keeping full error details in the final errors section.

  Enable default auto-detection for GitHub users and organizations when neither `--user` nor `--org` is provided.

  Fix full CLI help output for `--help`, `-h`, and `--help true`.

  Fix release version commits when inherited stdio commands return no captured output, run PR CI checks for full pull-request diffs instead of only the latest head commit, and move status display code out of the CLI entrypoint to clear line-limit warnings.

  Add `--pull-changes-to-fork` to update forked repositories from their upstream parent repositories.

  Reenable the fast test suite with local fixtures, shared test utilities, Bun unit tests, and opt-in slow integration coverage.

  Resolve PR 36 against the current codebase while preserving safer CLI startup, progress rendering, git operation, and version bump behavior.

  Suppress Git default-branch hints in CI checkout steps and replace the uncommitted-changes test's live GitHub dependency with a deterministic local fixture.

  Fetch before switching to the default branch and pull the default branch after switching.
