#!/usr/bin/env node

import { appendFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';

function runGit(args) {
  return execFileSync('git', args, { encoding: 'utf8' });
}

function setOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
  }

  console.log(`${name}=${value}`);
}

// Match the template's cumulative merge diff. If history is unavailable,
// widen to the tracked tree so a narrow last commit cannot hide earlier code.
function comparisonBase() {
  const parents = runGit(['rev-list', '--parents', '-n', '1', 'HEAD']).trim().split(/\s+/).slice(1);
  if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
    return parents.length === 2 ? parents[0] : null;
  }
  const before = process.env.PUSH_BEFORE;
  if (!before) return parents[0];
  if (!/^[a-f0-9]{40}$/.test(before)) return null;
  if (/^0+$/.test(before)) return null;
  return spawnSync('git', ['cat-file', '-e', `${before}^{commit}`]).status === 0 ? before : null;
}

function getChangedFiles(base) {
  if (base) {
    console.log(`Comparing ${base} to HEAD.`);
    return runGit(['diff', '--name-only', '-z', '--no-renames', base, 'HEAD', '--'])
      .split('\0')
      .filter(Boolean);
  }
  console.log('No complete comparison range. Checking all tracked files.');
  return runGit(['ls-tree', '-z', '--name-only', '-r', 'HEAD']).split('\0').filter(Boolean);
}

// Check both sides so that deleting real content, executable bits or symlinks
// under the placeholder name still runs tests.
function isPlaceholder(path, base) {
  if (!/(^|\/)\.gitkeep$/.test(path)) return false;
  return [base, 'HEAD'].filter(Boolean).every((ref) => {
    const entry = runGit(['ls-tree', '-z', ref, '--', `:(literal)${path}`]);
    if (!entry) return true;
    if (!entry.startsWith('100644 ') || Number(runGit(['cat-file', '-s', `${ref}:${path}`])) > 1024)
      return false;
    const content = runGit(['show', `${ref}:${path}`]);
    return (
      content === '' ||
      /^# \.gitkeep file auto-generated at [\dT:.Z-]+ for PR creation at branch [\w./-]+ for issue https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+(?:\n# Updated: [\dT:.Z-]+)*\n?$/.test(
        content
      )
    );
  });
}

function isExcludedFromCodeChanges(filePath) {
  if (filePath.endsWith('.md')) {
    return true;
  }

  return ['ci-logs/', 'docs/', 'dev/log/', 'data/', 'experiments/', 'examples/'].some((folder) =>
    filePath.startsWith(folder)
  );
}

function detectChanges() {
  console.log('Detecting file changes for CI/CD.\n');

  const base = comparisonBase();
  const changedFiles = getChangedFiles(base);

  console.log('Changed files:');
  if (changedFiles.length === 0) {
    console.log('  (none)');
  } else {
    changedFiles.forEach((file) => console.log(`  ${file.replaceAll('\n', '\\n').replaceAll('\r', '\\r')}`));
  }
  console.log('');

  const relevant = changedFiles.filter(
    (file) => !isExcludedFromCodeChanges(file) && !isPlaceholder(file, base)
  );
  setOutput(
    'changeset-changed',
    changedFiles.some((file) => /^\.changeset\/(?!README\.md$).*\.md$/.test(file))
  );
  const mjsChanged = relevant.some((file) => file.endsWith('.mjs'));
  setOutput('mjs-changed', mjsChanged ? 'true' : 'false');

  const shellChanged = changedFiles.some((file) => file.endsWith('.sh') || file.startsWith('.githooks/'));
  setOutput('shell-changed', shellChanged ? 'true' : 'false');

  const packageChanged = changedFiles.some((file) => ['package.json', 'package-lock.json'].includes(file));
  setOutput('package-changed', packageChanged ? 'true' : 'false');

  const docsChanged = changedFiles.some((file) => file.endsWith('.md'));
  setOutput('docs-changed', docsChanged ? 'true' : 'false');

  const workflowChanged = changedFiles.some(
    (file) => file.startsWith('.github/workflows/') || file.startsWith('.github/actions/')
  );
  setOutput('workflow-changed', workflowChanged ? 'true' : 'false');

  // Unclassified inputs may be executable or configuration.
  setOutput('any-code-changed', relevant.length > 0);
  console.log('\nChange detection completed.');
}

detectChanges();
