// Reproduce #56 using real local repositories and the same linked pull entry point.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runGit } from './common-test-utils.mjs'
import { pullWorktree, worktreeDetails } from '../git-worktrees.mjs'

const root = mkdtempSync(join(tmpdir(), 'pull-submodules-'))
const env = { ...process.env, GIT_ALLOW_PROTOCOL: 'file', GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.org' }
env.GIT_COMMITTER_NAME = env.GIT_AUTHOR_NAME
env.GIT_COMMITTER_EMAIL = env.GIT_AUTHOR_EMAIL
const git = (cwd, ...args) => runGit(args, { cwd, env })
const head = cwd => git(cwd, 'rev-parse', 'HEAD')
const commit = (cwd, text) => {
  writeFileSync(join(cwd, 'file'), text)
  git(cwd, 'add', '.')
  git(cwd, 'commit', '-m', text)
}
function repo(name) {
  const dir = join(root, name)
  git(root, 'init', '-b', 'main', dir)
  commit(dir, 'initial')
  return dir
}

function gitFactory(dir) {
  return {
    raw: async args => git(dir, ...args),
    status: async () => ({ files: git(dir, 'status', '--porcelain') ? [{ index: 'M' }] : [] })
  }
}

try {
  const leaf = repo('leaf')
  const lib = repo('lib')
  const parent = repo('parent')
  git(lib, 'submodule', 'add', leaf, 'nested')
  commit(lib, 'add nested')
  git(parent, 'submodule', 'add', '--name', 'library', lib, 'my lib')
  commit(parent, 'pin A')
  const clone = join(root, 'clone')
  git(root, 'clone', parent, clone)
  function checkout(branch, init = true) {
    const path = join(root, branch)
    git(clone, 'worktree', 'add', '--track', '-b', branch, path, 'origin/main')
    if (init) git(path, 'submodule', 'update', '--init', '--recursive')
    const module = join(path, 'my lib')
    return { path, module, pull: () => pullWorktree({ path, branch }, { gitFactory }) }
  }
  const clean = checkout('clean')
  const empty = checkout('empty', false)
  const dirty = checkout('dirty')
  const divergent = checkout('divergent')
  const recurseOff = checkout('recurse-off')
  const disabled = checkout('disabled')
  const failed = checkout('failed')
  const nestedDirty = checkout('nested-dirty')
  const old = head(clean.module)
  commit(leaf, 'new leaf')
  git(join(lib, 'nested'), 'pull', 'origin', 'main')
  commit(lib, 'advance nested')
  git(join(parent, 'my lib'), 'pull', 'origin', 'main')
  commit(parent, 'pin B')

  assert.equal(git(clean.path, 'status', '--short'), '')
  const first = await clean.pull()
  assert.equal(first.type, 'pulled', first.message)
  assert.equal(git(clean.path, 'status', '--short'), '')
  assert.equal(head(clean.module), head(lib))
  assert.equal(head(join(clean.module, 'nested')), head(leaf))
  assert.equal((await clean.pull()).type, 'pulled')
  assert.equal((await empty.pull()).type, 'pulled')
  assert.equal(git(empty.path, 'submodule', 'status')[0], '-')

  // Even if parent status hides local work, never overwrite it.
  git(clone, 'config', 'submodule.library.ignore', 'all')
  writeFileSync(join(dirty.module, 'file'), 'local edits')
  commit(divergent.module, 'local commit')
  const local = head(divergent.module)
  git(clone, 'config', 'submodule.recurse', 'true')
  writeFileSync(join(nestedDirty.module, 'nested', 'file'), 'nested edits')
  git(failed.module, 'remote', 'set-url', 'origin', join(root, 'missing'))
  for (const item of [dirty, divergent, nestedDirty, failed, disabled, recurseOff]) {
    if (item === disabled) git(clone, 'config', 'submodule.library.update', 'none')
    if (item === recurseOff) {
      git(clone, 'config', '--unset', 'submodule.library.update')
      git(clone, 'config', 'submodule.recurse', 'false')
    }
    const result = await item.pull()
    assert.equal(head(item.path), head(parent))
    assert.equal(head(item.module), item === divergent ? local : old)
    assert.equal(result.success, false)
    assert.match(worktreeDetails([result])[0], /my lib.*git submodule update/s)
  }
  assert.match(git(dirty.module, 'diff'), /local edits/)
  assert.match(git(join(nestedDirty.module, 'nested'), 'diff'), /nested edits/)
} finally {
  rmSync(root, { recursive: true, force: true })
}
