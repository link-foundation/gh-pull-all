import { existsSync } from 'node:fs'
import { join } from 'node:path'

// Read the configured name, which need not match the checkout path. Never
// override an explicit update policy or run a custom update command.
async function updatePolicy(raw, path) {
  const recurse = await raw(['config', '--type=bool', '--default', 'true', '--get', 'submodule.recurse'])
  if (recurse.trim() === 'false') throw new Error('submodule.recurse is disabled')
  const config = await raw(['config', '-z', '--file', '.gitmodules', '--list'])
  const entries = new Map(config.split('\0').map(entry => {
    const split = entry.indexOf('\n')
    return [entry.slice(0, split), entry.slice(split + 1)]
  }))
  for (const [key, value] of entries) {
    if (key.startsWith('submodule.') && key.endsWith('.path') && value === path) {
      const update = key.slice(0, -4) + 'update'
      return (await raw(['config', '--default', entries.get(update) || 'checkout', '--get', update])).trim()
    }
  }
  throw new Error('Missing submodule mapping in .gitmodules')
}

async function syncPin(raw, path, before, after) {
  const child = args => raw(['-C', path, ...args])
  const head = async () => (await child(['rev-parse', 'HEAD'])).trim()
  const current = await head()
  if (current !== after) {
    if (current !== before) throw new Error('Checkout differs from the previous pin')
    const status = await child(['status', '--porcelain', '--untracked-files=all', '--ignored', '--ignore-submodules=none'])
    if (status) throw new Error('Local changes or untracked files present')
    const policy = await updatePolicy(raw, path)
    if (policy !== 'checkout') throw new Error('Automatic checkout disabled by submodule update policy')
    // No --init, --force or --recursive. Each nested checkout needs its own
    // old-pin and cleanliness checks before Git may move it.
    await raw(['submodule', 'update', '--checkout', '--', `:(literal)${path}`])
    if (await head() !== after) throw new Error('Git left the checkout at a different commit')
  }
  return syncChangedPins(child, before, after)
}

async function syncChangedPins(raw, before, after) {
  const diff = await raw(['diff', '--raw', '--no-abbrev', '--no-renames', '--ignore-submodules=none', '-z', before, after, '--'])
  const fields = diff.split('\0')
  const failures = []
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const [from, to, oldPin, newPin] = fields[i].split(' ')
    if (from !== ':160000' || to !== '160000') continue
    const path = fields[i + 1]
    const root = (await raw(['rev-parse', '--show-toplevel'])).trimEnd()
    if (!existsSync(join(root, path, '.git'))) continue
    if (process.env.GH_PULL_ALL_DEBUG === '1') console.error(`[gh-pull-all] Checking ${path}: ${oldPin} -> ${newPin}`)
    try {
      const nested = await syncPin(raw, path, oldPin, newPin)
      failures.push(...nested.map(message => `${path}/${message}`))
    } catch (error) {
      failures.push(`${path}: ${error.message.trim()}`)
    }
  }
  return failures
}

export async function withSubmoduleSync(git, operation) {
  // --revs-only returns an empty string for an unborn branch.
  const revision = async () => (await git.raw(['rev-parse', '--revs-only', 'HEAD'])).trim()
  const before = await revision()
  const result = await operation()
  if (!before) return result
  const after = await revision()
  if (before === after) return result
  let failures
  try {
    failures = await syncChangedPins(args => git.raw(args), before, after)
  } catch (error) {
    failures = [error.message.trim()]
  }
  if (failures.length) {
    throw new Error(`Parent updated but submodule synchronization failed: ${failures.join('; ')}. Inspect git status and git submodule status --recursive, save local work, then run git submodule update --recursive if appropriate.`)
  }
  return result
}
