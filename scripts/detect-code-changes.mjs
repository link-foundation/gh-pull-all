#!/usr/bin/env node

import { appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

function runGit(args) {
  return execFileSync('git', args, { encoding: 'utf8' });
}

function setOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
  }

  console.log(`${name}=${value}`);
}

function isPullRequestEvent() {
  return process.env.GITHUB_EVENT_NAME === 'pull_request';
}

function getParentRefs() {
  const refs = runGit(['rev-list', '--parents', '-n', '1', 'HEAD']);
  return refs.trim().split(/\s+/).slice(1);
}

function getDiffFiles(fromRef, toRef = null) {
  const args = ['diff', '--name-only', '-z', '--no-renames', fromRef];
  if (toRef) {
    args.push(toRef);
  }

  const output = runGit(args);
  return output ? output.split('\0').filter(Boolean) : [];
}

function listFilesInHead() {
  const output = runGit(['ls-tree', '-z', '--name-only', '-r', 'HEAD']);
  return output ? output.split('\0').filter(Boolean) : [];
}

function getChangedFiles() {
  const parents = getParentRefs();
  const isMergeCommit = parents.length > 1;

  if (isPullRequestEvent() && isMergeCommit) {
    console.log('Pull request merge commit detected.');
    console.log('Comparing HEAD^1...HEAD^2 for full PR changes.');
    return getDiffFiles('HEAD^1...HEAD^2');
  }

  if (process.env.PUSH_BEFORE) {
    const before = process.env.PUSH_BEFORE;
    if (/^0+$/.test(before)) return listFilesInHead();
    return getDiffFiles(before, 'HEAD');
  }

  if (parents.length > 0) {
    console.log('Comparing HEAD^1 to HEAD.');
    return getDiffFiles('HEAD^1', 'HEAD');
  }

  console.log('No parent commit detected; listing all files in HEAD.');
  return listFilesInHead();
}

function isExcludedFromCodeChanges(filePath) {
  if (filePath.endsWith('.md')) {
    return true;
  }

  return ['.changeset/', 'docs/', 'dev/log/', 'data/', 'experiments/', 'examples/'].some((folder) =>
    filePath.startsWith(folder)
  );
}

function detectChanges() {
  console.log('Detecting file changes for CI/CD.\n');

  const changedFiles = getChangedFiles();

  console.log('Changed files:');
  if (changedFiles.length === 0) {
    console.log('  (none)');
  } else {
    changedFiles.forEach((file) => console.log(`  ${file.replaceAll('\n', '\\n').replaceAll('\r', '\\r')}`));
  }
  console.log('');

  const relevant = changedFiles.filter((file) => !isExcludedFromCodeChanges(file));
  setOutput(
    'changeset-changed',
    changedFiles.some((file) => /^\.changeset\/(?!README\.md$).*\.md$/.test(file))
  );
  const mjsChanged = relevant.some((file) => file.endsWith('.mjs'));
  setOutput('mjs-changed', mjsChanged ? 'true' : 'false');

  const shellChanged = relevant.some((file) => file.endsWith('.sh') || file.startsWith('.githooks/'));
  setOutput('shell-changed', shellChanged ? 'true' : 'false');

  const packageChanged = changedFiles.some((file) => ['package.json', 'package-lock.json'].includes(file));
  setOutput('package-changed', packageChanged ? 'true' : 'false');

  const docsChanged = changedFiles.some((file) => file.endsWith('.md'));
  setOutput('docs-changed', docsChanged ? 'true' : 'false');

  const workflowChanged = changedFiles.some(
    (file) => file.startsWith('.github/workflows/') || file.startsWith('.github/actions/')
  );
  setOutput('workflow-changed', workflowChanged ? 'true' : 'false');

  const codePattern =
    /\.(mjs|cjs|js|json|sh|yml|yaml|toml|Dockerfile)$|^\.github\/|^\.githooks\/|^\.npmrc$|^Dockerfile$/;
  const anyCodeChanged = relevant.some((file) => codePattern.test(file));
  setOutput('any-code-changed', anyCodeChanged ? 'true' : 'false');

  console.log('\nChange detection completed.');
}

detectChanges();
