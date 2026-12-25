#!/usr/bin/env node

import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';

function parseArgs(argv) {
  const options = { mode: 'changeset', bumpType: '', description: '' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--mode') {
      options.mode = argv[++i] || '';
    } else if (arg === '--bump-type') {
      options.bumpType = argv[++i] || '';
    } else if (arg === '--description') {
      options.description = argv[++i] || '';
    }
  }
  return options;
}

function run(command, args, { capture = false, allowFailure = false } = {}) {
  try {
    const output = execFileSync(command, args, {
      encoding: 'utf8',
      stdio: capture ? ['ignore', 'pipe', allowFailure ? 'pipe' : 'inherit'] : 'inherit',
    });
    return typeof output === 'string' ? output.trim() : '';
  } catch (error) {
    if (allowFailure) {
      return '';
    }
    throw error;
  }
}

function setOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
  }
  console.log(`${name}=${value}`);
}

function readVersion(ref = '') {
  if (ref) {
    const content = run('git', ['show', `${ref}:package.json`], { capture: true });
    return JSON.parse(content).version;
  }
  return JSON.parse(readFileSync('package.json', 'utf8')).version;
}

function syncCliFallbackVersion(version) {
  const cliPath = 'gh-pull-all.mjs';
  const source = readFileSync(cliPath, 'utf8');
  const updated = source.replace(
    /let version = '[^']+' \/\/ Fallback version/,
    `let version = '${version}' // Fallback version`
  );
  if (updated === source) {
    throw new Error(`Could not update fallback version in ${cliPath}.`);
  }
  writeFileSync(cliPath, updated);
}

function checkReleaseFiles(version) {
  const changed = run('git', ['diff', '--name-only', 'HEAD'], { capture: true }).split('\n');
  for (const file of changed) {
    if (
      !['package.json', 'package-lock.json', 'CHANGELOG.md', 'gh-pull-all.mjs'].includes(file) &&
      !/^\.changeset\/[^/]+\.md$/.test(file)
    ) {
      throw new Error(`Unexpected release change: ${file}`);
    }
  }
  const original = execFileSync('git', ['show', 'HEAD:gh-pull-all.mjs'], { encoding: 'utf8' });
  const expected = original.replace(
    /let version = '[^']+' \/\/ Fallback version/,
    `let version = '${version}' // Fallback version`
  );
  if (readFileSync('gh-pull-all.mjs', 'utf8') !== expected) {
    throw new Error('Release may only update the fallback version in gh-pull-all.mjs.');
  }
  const manifest = JSON.parse(run('git', ['show', 'HEAD:package.json'], { capture: true }));
  manifest.version = version;
  if (JSON.stringify(manifest) !== JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')))) {
    throw new Error('Unexpected package metadata change.');
  }
}

function pushRelease(base) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const result = spawnSync('git', ['push', 'origin', 'HEAD:main'], { encoding: 'utf8' });
    if (result.status === 0) return;
    const message = result.stderr || String(result.error);
    if (/GH006|GH013|repository rule/i.test(message)) {
      throw new Error(`${message}\nAllow the release bot to push version commits in the main branch rules.`);
    }
    if (!/non-fast-forward|fetch first/i.test(message) || attempt === 3) throw new Error(message);
    run('git', ['fetch', 'origin', 'main']);
    // Rebase only over changes outside the tested tree and package. A new
    // release or source change must be planned by the run for that revision.
    const delta = run('git', ['diff', '--name-only', base, 'origin/main'], { capture: true });
    if (delta && !delta.split('\n').every((file) => /^(docs|dev\/log)\//.test(file))) {
      throw new Error('main advanced beyond the validated tree. Resume on the latest main run.');
    }
    console.log(`Concurrent documentation push. Rebasing release for attempt ${attempt + 1}.`);
    run('git', ['rebase', 'origin/main']);
  }
}

async function main() {
  const { mode, bumpType } = parseArgs(process.argv.slice(2));
  if (!['changeset', 'instant'].includes(mode)) {
    throw new Error(`Invalid mode: ${mode}`);
  }
  if (mode === 'instant' && !['major', 'minor', 'patch'].includes(bumpType)) {
    throw new Error('--bump-type must be major, minor, or patch for instant mode.');
  }

  run('git', ['config', 'user.name', 'github-actions[bot]']);
  run('git', ['config', 'user.email', 'github-actions[bot]@users.noreply.github.com']);
  run('git', ['fetch', 'origin', 'main']);

  const localHead = run('git', ['rev-parse', 'HEAD'], { capture: true });
  const remoteHead = run('git', ['rev-parse', 'origin/main'], { capture: true });
  if (localHead !== remoteHead) {
    throw new Error('main advanced since validation. Run release.yml on the new main revision.');
  }

  const oldVersion = readVersion();
  console.log(`Current version: ${oldVersion}`);

  if (mode === 'changeset') {
    run('npm', ['run', 'changeset:version']);
  } else {
    run('npm', ['version', bumpType, '--no-git-tag-version']);
    syncCliFallbackVersion(readVersion());
  }

  const newVersion = readVersion();
  setOutput('new_version', newVersion);

  if (newVersion === oldVersion) throw new Error('Release produced no version change.');
  checkReleaseFiles(newVersion);
  // Changesets consume tracked files. Never pick up unrelated untracked files.
  run('git', ['add', '-u']);
  run('git', ['add', '--', 'package.json', 'gh-pull-all.mjs']);
  run('git', ['commit', '-m', newVersion]);
  pushRelease(localHead);
  setOutput('version_committed', 'true');
  setOutput('already_released', 'false');
}

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  if (process.env.DEBUG) {
    console.error(error.stack);
  }
  process.exit(1);
});
