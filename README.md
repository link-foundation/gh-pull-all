[![npm version](https://img.shields.io/npm/v/gh-pull-all)](https://www.npmjs.com/package/gh-pull-all)
[![GitHub release](https://img.shields.io/github/v/release/link-foundation/gh-pull-all)](https://github.com/link-foundation/gh-pull-all/releases)
[![Checks and release](https://github.com/link-foundation/gh-pull-all/actions/workflows/release.yml/badge.svg)](https://github.com/link-foundation/gh-pull-all/actions/workflows/release.yml)
[![Open in Gitpod](https://img.shields.io/badge/Gitpod-ready--to--code-f29718?logo=gitpod)](https://gitpod.io/#https://github.com/link-foundation/gh-pull-all)
[![Open in GitHub Codespaces](https://img.shields.io/badge/GitHub%20Codespaces-Open-181717?logo=github)](https://github.com/codespaces/new?hide_repo_select=true&ref=main&repo=link-foundation/gh-pull-all)

# gh-pull-all

The script that pulls it all - efficiently sync all repositories from a GitHub organization or user account with parallel processing, auto-detection, and real-time status updates.

## Features

- 🚀 **Parallel Processing**: Configure concurrent operations with `--threads` option (default: 8)
- 📊 **Real-time Status**: In-place updating display shows progress for each repository
- 🔄 **Smart Updates**: Automatically pulls existing repos and clones new ones
- 🍴 **Fork Sync**: Update forked repositories from their upstream parent repositories with `--pull-changes-to-fork`
- 🔐 **SSH Support**: Use SSH URLs for cloning with `--ssh` flag
- ⚡ **Flexible Threading**: Use `--single-thread` for sequential processing or customize with `--threads N`
- 🎯 **Comprehensive**: Works with both organizations and user accounts
- 🔍 **Auto Detection**: Omit `--org` and `--user` to detect the GitHub owner from local repositories or an empty target directory name
- 🔑 **Smart Authentication**: Automatic GitHub CLI integration for seamless private repo access
- 🛡️ **Error Handling**: Graceful handling of rate limits, authentication, and network issues
- 📈 **Visual Progress Bar**: Color-coded progress bar shows real-time status (green=success, red=failed, yellow=skipped, cyan=active, gray=pending)
- 🖥️ **Smart Terminal Display**: Windowed display mode automatically adjusts to terminal height for large repo counts
- 🌳 **Git Worktree Support**: Fetches and pulls every active worktree, and checks all of them before deleting anything (use `--no-worktrees` to opt out)
- 🔍 **Uncommitted Changes Detection**: Skips worktrees with staged or unstaged tracked changes by default
- 📋 **Error Summary**: Numbered error tracking with detailed error list at completion
- ⚡ **Smooth Updates**: 10 FPS render loop for fluid terminal animations in multi-thread mode

## Quick Start

```bash
# Auto-detect from local repository remotes or the current folder name
gh-pull-all

# Clone all repositories from a user account
gh-pull-all --user octocat

# Clone all repositories from an organization
gh-pull-all --org github

# Names can also be GitHub URLs
gh-pull-all --user github.com/octocat

# Use SSH for cloning with custom thread count
gh-pull-all --user octocat --ssh --threads 16

# Sync forked repositories from their upstream parent repositories
gh-pull-all --user octocat --pull-changes-to-fork

# Sequential processing for debugging
gh-pull-all --org myorg --single-thread
```

## Installation

### Global Installation (Recommended)

Install globally for system-wide access:

```bash
# Using bun
bun install -g gh-pull-all

# Using npm
npm install -g gh-pull-all

# After installation, use anywhere:
gh-pull-all --help
```

### Uninstall

Remove the global installation:

```bash
# Using bun
bun uninstall -g gh-pull-all

# Using npm
npm uninstall -g gh-pull-all
```

### Local Installation

```bash
# Clone the repository
git clone https://github.com/link-foundation/gh-pull-all.git
cd gh-pull-all

# Make the script executable
chmod +x gh-pull-all.mjs

# Run it
./gh-pull-all.mjs --help
```

## Usage

```
Usage: gh-pull-all [--org <organization-or-url> | --user <username-or-url>] [options]

Omit --org and --user to auto-detect the GitHub owner from local repositories or the target directory name.

Options:
  -o, --org            GitHub organization name or URL
  -u, --user           GitHub username or URL
  -t, --token          GitHub personal access token (optional for public repos)
  -s, --ssh            Use SSH URLs for cloning (requires SSH key setup)
  -d, --dir            Target directory for repositories (default: current directory)
  -j, --threads        Number of concurrent operations (default: 8)
      --single-thread  Run operations sequentially (equivalent to --threads 1)
      --live-updates   Enable live in-place status updates (default: true)
      --no-live-updates Disable live updates for terminal history preservation
      --delete         Delete all cloned repositories after confirmation
      --pull-from-default Pull default branch changes into the current branch
      --switch-to-default Switch each repository to its default branch
      --pull-changes-to-fork Update forks from their upstream parent repositories
      --worktrees      Process all active git worktrees (default: true)
      --no-worktrees   Process only the main worktree of each repository
      --retry <n>               Extra attempts for transient fetch failures (default 1, 0 disables)
      --ff-only                 Require a fast-forward (default for ordinary pulls)
      --rebase                  Rebase local commits instead of merging
  -X, --strategy-option <side>  Merge and favor ours or theirs for conflicting hunks
      --stash-dirty-worktrees   Stash tracked edits for in-place pulls and restore the index
      --skip-stale-worktrees    Skip missing linked worktrees (default)
      --prune-stale-worktrees   Immediately prune stale Git worktree metadata
  -h, --help           Show help
```

## Auto Detection

When neither `--org` nor `--user` is provided, `gh-pull-all` enables auto mode by default:

1. It checks child folders in the current directory, or in the directory passed with `--dir`.
2. It inspects child folders that are git repositories and reads their GitHub remotes.
3. If all detected GitHub remotes belong to one owner, it validates whether that owner is a GitHub user or organization and asks for confirmation.
4. If the target directory is empty, it tries the target directory name as a GitHub user or organization and asks for confirmation.
5. If detection is ambiguous or invalid, it prompts for a GitHub name or URL such as `github.com/name`.

No preferences are written to `.gh-pull-all`; pass `--user` or `--org` when you want to skip detection.

## Authentication

The script supports multiple authentication methods for accessing private repositories:

### 1. GitHub CLI (Recommended)
If you have [GitHub CLI](https://cli.github.com/) installed and authenticated, the script will automatically use your credentials:

```bash
# Authenticate with GitHub CLI (one-time setup)
gh auth login

# Script automatically detects and uses gh CLI authentication
gh-pull-all --org myorg  # Includes private repos!
```

### 2. Environment Variable
Set the `GITHUB_TOKEN` environment variable:

```bash
export GITHUB_TOKEN=ghp_your_token_here
gh-pull-all --org myorg
```

### 3. Command Line Token
Pass the token directly with `--token`:

```bash
gh-pull-all --org myorg --token ghp_your_token_here
```

### Authentication Priority
The script uses this fallback chain:
1. `--token` command line argument (highest priority)
2. `GITHUB_TOKEN` environment variable
3. GitHub CLI authentication (if `gh` is installed and authenticated)
4. No authentication (public repos only)

## Examples

```bash
# Auto-detect owner from local git remotes or an empty directory name
gh-pull-all

# Basic usage - sync all public repos from a user
gh-pull-all --user octocat

# GitHub URL input
gh-pull-all --org https://github.com/github

# Sync all repos (including private) using GitHub CLI auth
gh-pull-all --org myorg  # Automatically uses gh CLI if authenticated

# Sync organization repos with environment token
export GITHUB_TOKEN=ghp_your_token_here
gh-pull-all --org myorg

# Sync with explicit token
gh-pull-all --org github --token ghp_your_token_here

# Use SSH for cloning (faster for multiple repos)
gh-pull-all --user octocat --ssh

# Custom directory and thread count
gh-pull-all --org myorg --dir ./repositories --threads 16

# Single-threaded for debugging or rate limit issues
gh-pull-all --user octocat --single-thread

# Maximum concurrency (be careful with rate limits)
gh-pull-all --org myorg --threads 20

# Disable live updates for terminal history preservation
gh-pull-all --user octocat --no-live-updates

# Update forked repositories from their upstream parent repositories
gh-pull-all --user octocat --pull-changes-to-fork

# Update forks using SSH remotes
gh-pull-all --user octocat --pull-changes-to-fork --ssh

# Process only the main worktree of each repository
gh-pull-all --user octocat --no-worktrees
```

## Git Worktrees

Repositories often have additional checkouts created with `git worktree add`. By default `gh-pull-all` treats every active worktree as a first-class checkout:

- **Pull**: after the main worktree is updated, each linked worktree is fetched and pulled on its own branch.
- **Skip rules per worktree**: staged or unstaged tracked edits, detached linked checkouts, missing upstreams and missing directories are reported separately. Untracked files alone allow a pull. Git still refuses to overwrite a conflicting untracked file.
- **Submodule pins**: After a pull changes a pin, gh-pull-all updates initialized submodules that still match the previous pin and have no local changes, including nested submodules. It leaves uninitialized modules alone. An explicit `submodule.recurse=false` or a submodule update policy other than `checkout` disables automatic checkout. If a checkout is unsafe, disabled or fails, the report identifies the mismatch even though the parent advanced. Inspect `git submodule status --recursive`, save any local work and run `git submodule update --recursive` when appropriate.
- **Partial updates**: `Pulled 2 of 3 worktrees, 1 failed` counts the main checkout too. A linked failure gets a yellow partial status even when the main checkout was skipped. A failed main operation remains an error. The final report includes checkout paths, branches and recovery advice.
- **`--switch-to-default`**: Git refuses to check out a branch that another worktree already holds, so when the default branch lives in a linked worktree it is pulled there instead of failing.
- **`--pull-changes-to-fork`**: the upstream sync runs inside the worktree that holds the upstream default branch, and the remaining worktrees are pulled afterwards.
- **`--delete`**: deletion is skipped when any worktree (main or linked) has uncommitted changes, and also when linked worktrees live outside the repository directory, because removing the repository would break them.

Use `--no-worktrees` to restrict every operation to the main worktree only.

### Recovering from pull problems

A force-push between Git advertising a branch and fetching its objects can cause `upload-pack: not our ref`. The branch can be unrelated to the checkout being pulled. The CLI retries a transient fetch or pull once with fresh refs. Use `--retry 0` to disable retries or `--retry 2` for two extra attempts. Set `GH_PULL_ALL_DEBUG=1` to trace retries. Persistent errors warrant a manual `git status`, `git branch -vv` and `git pull --ff-only` in the reported directory.

- Ordinary pulls use `--ff-only` even if Git is configured to merge or rebase. On divergence, review local commits first. Choose **one** of `--ff-only`, `--rebase` (replays local commits), `-X ours` or `-X theirs` (merges and favors local or incoming edits in conflicting hunks). These options also control explicit default-branch and fork integrations, which otherwise retain their merge behavior. They apply across the run. A strategy can discard conflicting edits and may still require manual resolution. Push operations never force-push.
- `--stash-dirty-worktrees` saves tracked edits before an in-place pull and reapplies them with their staged state even if the pull fails. If restoration fails, inspect `git status` and `git stash list` for the retained stash. Commit or stash manually before switching branches.
- `--skip-stale-worktrees` leaves stale records alone by default. Check for unmounted drives before opting into `--prune-stale-worktrees`, which runs `git worktree prune --expire now`. Lock temporarily unavailable checkouts with `git worktree lock` first. Neither option changes deletion checks. Untracked files still count during deletion.

## Fork Synchronization

The `--pull-changes-to-fork` option updates forked repositories from their upstream parent repositories. It detects forks from GitHub metadata, adds or updates the local `upstream` remote, fetches the upstream default branch, merges it into the matching local fork branch, and pushes the synchronized branch back to the fork.

Non-fork repositories are skipped. Repositories with uncommitted local changes are skipped to avoid overwriting work. Merge conflicts are reported in the final error summary for manual resolution.

This option cannot be combined with `--pull-from-default` or `--switch-to-default`.

## Status Display

The script shows real-time progress with visual indicators. By default, it uses live in-place updates for a dynamic experience. Use `--no-live-updates` to disable in-place updates if you need to preserve terminal history.

### Status Icons
- ⏳ `pending` - Repository queued for processing
- 📦 `cloning` - Currently cloning repository  
- 📥 `pulling` - Currently pulling updates
- ✅ `success` - Operation completed successfully
- ❌ `failed` - Operation failed (see error message)
- ⚠️ `skipped` - Repository skipped (e.g., private repo without token)
- 🔄 `uncommitted` - Has uncommitted changes, pull skipped

### Visual Progress Bar
In multi-thread mode with live updates, the script displays a color-coded progress bar:
- 🟩 Green segments = Successfully completed
- 🟥 Red segments = Failed operations
- 🟨 Yellow segments = Skipped or uncommitted changes
- 🟦 Cyan segments = Currently processing
- ⬜ Gray segments = Pending operations

### Display Modes
- **Live Updates Mode** (default): Dynamic in-place updates with progress bar and windowed display
- **Append-Only Mode** (`--no-live-updates`): Traditional line-by-line output for terminal history preservation
- **Windowed Display**: Automatically adjusts visible repositories based on terminal height to prevent scrolling

## Requirements

- [Bun](https://bun.sh/) (>=1.2.0) or [Node.js](https://nodejs.org/) (>=22.17.0) runtime
- Git installed and configured
- For private repositories (optional):
  - [GitHub CLI](https://cli.github.com/) (recommended) OR
  - GitHub personal access token (via `--token` or `GITHUB_TOKEN` env var)
- SSH keys configured (if using `--ssh` option)

## Testing

The project includes a comprehensive test suite:

```bash
# Run the fast direct-execution suite
npm test

# Run the Bun unit tests
npm run test:bun

# Run fast tests explicitly, or include slow integration tests
npm run test:fast
npm run test:all

# Run specific test categories
node tests/test-cli-simple.mjs      # CLI validation tests
node tests/test-github-api.mjs      # GitHub API integration tests
node tests/test-file-operations.mjs # File system and git operations
node tests/test-threading.mjs       # Thread configuration tests
node tests/test-parallel.mjs        # Parallel processing tests
node tests/test-integration-fast.mjs # Fast local integration tests
node tests/test-integration-slow.mjs # End-to-end integration tests
```

### CI and releases

Run `npm ci` and `npm run check:quality` before submitting changes. Use `npm run format` to format release scripts and workflows. To run these checks on local commits, use `npm run hooks:install` in this checkout. Add one [changeset](.changeset/README.md) for a code change. CI manages package versions.

Pushes to a pull request run the fast suite for code changes. Marking a draft ready runs the full integration suite. For a focused run with local Git fixtures, use `node tests/test-all.mjs test-integration-fast.mjs test-release-state.mjs`.

CLI tests use local Git remotes, a fake `gh` executable and controlled GitHub API responses. They still load dependencies through use-m. To diagnose repository lookup failures in the CLI, set `GH_PULL_ALL_DEBUG=1` to include the HTTP status on stderr.

The **Checks and release** workflow publishes on pushes to `main`. A manual run checks the selected revision by default. To resume an interrupted release, select the latest `main` and enable **publish**. CI checks the npm version and the GitHub release independently. If npm already has the version, CI can complete its missing GitHub release at the published commit before processing a new changeset. After a successful upload, allow up to 25 minutes for registry verification. Set the Actions repository variable `GH_PULL_ALL_DEBUG` to `1` for additional registry and preflight diagnostics. It defaults to off.

Release preflight checks [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) first. Configure the GitHub publisher for `link-foundation/gh-pull-all`, workflow `release.yml`, and allow **npm publish**. Remove the optional `NPM_TOKEN` secret once trusted publishing works. For bootstrap, use a granular token with publish access. A successful identity check alone cannot prove write access. If neither method verifies, tests still run and publication fails before versioning. When the version already exists and no changesets are pending, GitHub release recovery needs no npm credentials.

## Rate Limits

- **Unauthenticated**: 60 requests per hour (public repos only)
- **Authenticated**: 5,000 requests per hour (includes private repos)
- Authentication is automatically handled if GitHub CLI is set up
- Use `--threads 1` or `--single-thread` if hitting rate limits

## Troubleshooting

gh-pull-all loads its npm dependencies at runtime through [use-m](https://github.com/link-foundation/use-m). If the tool fails during startup (for example `TypeError: ... is not a function`), these environment variables help:

```bash
# Trace which use-m was loaded and which export was picked for every package
GH_PULL_ALL_DEBUG=1 gh-pull-all --help

# Pin the use-m loader (comma-separated list of URLs, tried in order)
GH_PULL_ALL_USE_M_URL=https://unpkg.com/use-m@8.16.2/use.js gh-pull-all --org my-org
```

Please include the `GH_PULL_ALL_DEBUG=1` output when [reporting an issue](https://github.com/link-foundation/gh-pull-all/issues).

## License

This project is released into the public domain under The Unlicense - see [LICENSE](LICENSE) file for details.
