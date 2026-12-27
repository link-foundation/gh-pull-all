export function readThreadOption(args) {
  let value

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]

    if (arg === '--threads' || arg === '-j') {
      value = args[i + 1]
      i++
    } else if (arg.startsWith('--threads=')) {
      value = arg.slice('--threads='.length)
    } else if (arg.startsWith('-j') && arg.length > 2) {
      value = arg.slice(2)
    }
  }

  return value === undefined ? undefined : Number(value)
}

// Validate parsed yargs options. Only an explicit thread count conflicts
// with --single-thread. Omitting both owner options enables auto-detection.
export function validateOptions(argv, explicitThreads) {
  if (argv.skipStaleWorktrees && argv.pruneStaleWorktrees) throw new Error('Choose either --skip-stale-worktrees or --prune-stale-worktrees')
  if (!Number.isSafeInteger(argv.retry) || argv.retry < 0) throw new Error('--retry requires a non-negative integer')
  if ([argv.ffOnly, argv.rebase, argv.strategyOption].filter(Boolean).length > 1 || Array.isArray(argv.strategyOption)) {
    throw new Error('Choose one of --ff-only, --rebase or -X ours/theirs')
  }
  const threads = explicitThreads === undefined ? argv.threads : explicitThreads

  if (argv.org && argv.user) {
    throw new Error('You cannot specify both --org and --user')
  }
  if (!Number.isFinite(threads)) {
    throw new Error('Thread count must be a number')
  }
  if (threads < 1) {
    throw new Error('Thread count must be at least 1')
  }
  if (argv['single-thread'] && explicitThreads !== undefined) {
    throw new Error('Cannot specify both --single-thread and --threads')
  }
  if (argv['pull-from-default'] && argv['switch-to-default']) {
    throw new Error('Cannot specify both --pull-from-default and --switch-to-default')
  }
  if (argv['pull-changes-to-fork'] && argv['switch-to-default']) {
    throw new Error('Cannot specify both --pull-changes-to-fork and --switch-to-default')
  }
  if (argv['pull-changes-to-fork'] && argv['pull-from-default']) {
    throw new Error('Cannot specify both --pull-changes-to-fork and --pull-from-default')
  }
  return true
}
