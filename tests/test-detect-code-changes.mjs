#!/usr/bin/env node

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const rootDir = resolve(import.meta.dirname, '..');
const scriptPath = resolve(rootDir, 'scripts/detect-code-changes.mjs');

function runGit(repoDir, args) {
  return execFileSync('git', args, {
    cwd: repoDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function commitFile(repoDir, filePath, content, message) {
  const fullPath = join(repoDir, filePath);
  mkdirSync(resolve(fullPath, '..'), { recursive: true });
  writeFileSync(fullPath, content);
  runGit(repoDir, ['add', filePath]);
  runGit(repoDir, ['commit', '-m', message]);
}

function setupRepo() {
  const repoDir = mkdtempSync(join(tmpdir(), 'detect-code-changes-'));

  runGit(repoDir, ['init', '-b', 'main']);
  runGit(repoDir, ['config', 'user.name', 'Test User']);
  runGit(repoDir, ['config', 'user.email', 'test@example.com']);
  commitFile(repoDir, 'README.md', '# Test\n', 'initial commit');

  return repoDir;
}

function runDetector(repoDir, eventName = 'push', before = '') {
  const outputFile = join(repoDir, 'github-output.txt');
  const stdout = execFileSync(process.execPath, [scriptPath], {
    cwd: repoDir,
    encoding: 'utf8',
    env: {
      ...process.env,
      GITHUB_EVENT_NAME: eventName,
      PUSH_BEFORE: before,
      GITHUB_OUTPUT: outputFile,
    },
  });

  const outputs = Object.fromEntries(
    readFileSync(outputFile, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => line.split('='))
  );

  return { stdout, outputs };
}

function withRepo(testFn) {
  const repoDir = setupRepo();
  try {
    testFn(repoDir);
  } finally {
    rmSync(repoDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

withRepo((repoDir) => {
  commitFile(repoDir, '.gitkeep', '', 'remove placeholder equivalent');

  const { outputs, stdout } = runDetector(repoDir);

  assert.match(stdout, /Changed files:\n  \.gitkeep/);
  assert.equal(outputs['any-code-changed'], 'false');
  assert.equal(outputs['mjs-changed'], 'false');
  assert.equal(outputs['workflow-changed'], 'false');
});

withRepo((repoDir) => {
  commitFile(repoDir, 'scripts/example.mjs', 'console.log("ok");\n', 'add script');

  const { outputs } = runDetector(repoDir);

  assert.equal(outputs['any-code-changed'], 'true');
  assert.equal(outputs['mjs-changed'], 'true');
});

withRepo((repoDir) => {
  runGit(repoDir, ['checkout', '-b', 'feature']);
  commitFile(repoDir, 'scripts/example.mjs', 'console.log("ok");\n', 'add script');
  commitFile(repoDir, '.gitkeep', '', 'remove placeholder equivalent');
  runGit(repoDir, ['checkout', 'main']);
  runGit(repoDir, ['merge', '--no-ff', '--no-edit', 'feature']);

  const { outputs, stdout } = runDetector(repoDir, 'pull_request');

  assert.match(stdout, /Changed files:\n  \.gitkeep\n  scripts\/example\.mjs/);
  assert.equal(outputs['any-code-changed'], 'true');
  assert.equal(outputs['mjs-changed'], 'true');
});

withRepo(repo => {
  commitFile(repo, '.githooks/pre-commit', '#!/bin/sh', 'add hook');
  assert.equal(runDetector(repo).outputs['shell-changed'], 'true');
  commitFile(repo, '.github/actions/setup/action.yml', '', 'add action');
  assert.equal(runDetector(repo).outputs['workflow-changed'], 'true');
});

withRepo(repo => {
  commitFile(repo, 'dev/log/evidence.json', '{}', 'archive evidence');
  assert.equal(runDetector(repo).outputs['any-code-changed'], 'false');
  commitFile(repo, 'experiments/repro.mjs', '', 'experiment');
  assert.equal(runDetector(repo).outputs['mjs-changed'], 'false');
  commitFile(repo, 'scripts/first.mjs', '', 'change code');
  commitFile(repo, 'README.md', 'text', 'docs');
  const output = execFileSync(process.execPath, [scriptPath], {
    cwd: repo, encoding: 'utf8',
    env: { ...process.env, PUSH_BEFORE: runGit(repo, ['rev-parse', 'HEAD~2']), GITHUB_EVENT_NAME: 'push' },
  });
  assert.match(output, /any-code-changed=true/);
});

withRepo(repo => {
  const script = resolve(rootDir, 'scripts/check-version.mjs');
  commitFile(repo, 'package.json', '{"name":"test","version":"1.0.0"}', 'package');
  const base = runGit(repo, ['rev-parse', 'HEAD']);
  const check = (sha = base) => execFileSync(process.execPath, [script], {
    cwd: repo, stdio: 'pipe',
    env: { GITHUB_BASE_SHA: sha, GITHUB_HEAD_REF: 'changeset-release/spoof', PATH: process.env.PATH },
  });
  commitFile(repo, 'package.json', JSON.stringify({ name: 'test', version: '1.0.0' }, null, 2), 'format');
  check();
  assert.throws(() => check('unknown-ref'));
  commitFile(repo, 'package.json', '{"name":"test","version":"2.0.0"}', 'manual bump');
  assert.throws(() => check(), /Manual version change/);
});

withRepo(repo => {
  commitFile(repo, 'scripts/check', '#!/bin/sh', 'new unclassified input');
  assert.equal(runDetector(repo).outputs['any-code-changed'], 'true');
  commitFile(repo, 'README.md', 'docs only', 'later documentation');
  // Without a synthetic merge we cannot infer the full PR from its last commit.
  assert.equal(runDetector(repo, 'pull_request').outputs['any-code-changed'], 'true');
  assert.equal(runDetector(repo, 'push', 'b'.repeat(40)).outputs['any-code-changed'], 'true');
  commitFile(repo, '.changeset/config.json', '{}', 'release configuration');
  assert.equal(runDetector(repo).outputs['any-code-changed'], 'true');
  commitFile(repo, 'experiments/probe.sh', 'true', 'shellcheck input');
  const { outputs } = runDetector(repo);
  assert.equal(outputs['shell-changed'], 'true');
  assert.equal(outputs['any-code-changed'], 'false');
  commitFile(repo, '.gitkeep', '# .gitkeep file auto-generated at 2026-06-29T09:03:36.367Z for PR creation at branch issue-44 for issue https://github.com/link-foundation/gh-pull-all/issues/44\n# Updated: 2026-08-17T08:59:51.252Z', 'generated');
  assert.equal(runDetector(repo).outputs['any-code-changed'], 'false');
  commitFile(repo, '.gitkeep', 'real content', 'not a placeholder');
  assert.equal(runDetector(repo).outputs['any-code-changed'], 'true');
  commitFile(repo, '.gitkeep', '', 'removes real content');
  assert.equal(runDetector(repo).outputs['any-code-changed'], 'true');
  commitFile(repo, 'other/.gitkeep', '', 'empty placeholder');
  assert.equal(runDetector(repo).outputs['any-code-changed'], 'false');
});

console.log('Change detection behavior is valid.');
