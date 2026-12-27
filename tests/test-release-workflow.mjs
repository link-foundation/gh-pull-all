#!/usr/bin/env node

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const testDir = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(testDir, '..');

function read(relativePath) {
  return readFileSync(resolve(rootDir, relativePath), 'utf8');
}

function assertIncludesInOrder(content, first, second) {
  const firstIndex = content.indexOf(first);
  const secondIndex = content.indexOf(second);

  assert.notEqual(firstIndex, -1, `${first} should be present`);
  assert.notEqual(secondIndex, -1, `${second} should be present`);
  assert.ok(firstIndex < secondIndex, `${first} should appear before ${second}`);
}

const releaseWorkflowPath = resolve(rootDir, '.github/workflows/release.yml');
const publishWorkflowPath = resolve(rootDir, '.github/workflows/publish.yml');

assert.equal(existsSync(publishWorkflowPath), false, 'publish.yml should be replaced by release.yml');
assert.equal(existsSync(releaseWorkflowPath), true, 'release.yml should exist for npm trusted publishing');

const workflow = read('.github/workflows/release.yml');
assert.match(workflow, /^name: Checks and release/m);
assert.match(
  workflow,
  /^env:\n\s+GIT_CONFIG_COUNT:\s+'1'\n\s+GIT_CONFIG_KEY_0:\s+init\.defaultBranch\n\s+GIT_CONFIG_VALUE_0:\s+main/m,
  'workflow should set Git runtime config before checkout actions run'
);
assert.match(workflow, /^\s+pull_request:/m);
assert.match(workflow, /^\s+workflow_dispatch:/m);
assert.match(workflow, /branches:\s*\n\s+- main/);
assert.match(workflow, /^\s+detect-changes:/m);
assert.match(workflow, /run: node scripts\/detect-code-changes\.mjs/);
assert.match(workflow, /fetch-depth:\s*0/);
assert.match(workflow, /mjs-changed:\s*\$\{\{ steps\.changes\.outputs\.mjs-changed \}\}/);
assert.match(workflow, /shell-changed:\s*\$\{\{ steps\.changes\.outputs\.shell-changed \}\}/);
assert.match(workflow, /any-code-changed:\s*\$\{\{ steps\.changes\.outputs\.any-code-changed \}\}/);
assert.match(workflow, /^\s+version-check:/m);
assert.match(workflow, /^\s+changeset-check:/m);
assert.match(workflow, /^\s+needs: \[detect-changes, version-check, changeset-check, audit, quality, workflows\]/m);
assert.match(workflow, /!cancelled\(\)/);
assert.doesNotMatch(workflow, /ubuntu-latest|run: npm install|github\.head_ref/);
assert.match(workflow, /types: \[synchronize, ready_for_review\]/);
assert.match(workflow, /run: node scripts\/preflight-npm\.mjs/);
assert.match(workflow, /npm audit --package-lock-only --audit-level=high/);
assert.match(workflow, /run: npm run test:all/);
assert.match(workflow, /group: main-writer-.*\n +cancel-in-progress: false/);
assert.match(workflow, /github.ref == 'refs\/heads\/main' &&\s+\(github.event_name == 'push' \|\| inputs.publish\)/);
assert.match(workflow, /needs.test.result == 'success' && needs.release-preflight.result == 'success'/);
assertIncludesInOrder(workflow, 'recover_commit', 'node scripts/version-and-commit.mjs');
assertIncludesInOrder(workflow, 'node scripts/publish-to-npm.mjs', 'name: Smoke-test published npm package');
const jobs = workflow.split('\njobs:\n')[1].split(/^  (?=[a-z-]+:$)/m).filter(Boolean);
const gate = jobs.find(job => job.startsWith('pipeline-status:'));
assert.ok(gate);
for (const [, action] of workflow.matchAll(/uses: (\S+)/g)) {
  assert.match(action, /@(?:[a-f0-9]{40}|sha256:[a-f0-9]{64})$/, action);
}
const preflight = jobs.find(job => job.startsWith('release-preflight:'));
const release = jobs.find(job => job.startsWith('release:'));
assert.doesNotMatch(jobs.find(job => job.startsWith('test:')), /release-preflight|NPM_TOKEN/);
assert.match(preflight, /github.ref == 'refs\/heads\/main' && .*github.event_name == 'push' \|\| inputs.publish/);
assert.match(preflight, /method: \$\{\{ steps.auth.outputs.method \}\}/);
assert.match(preflight, /HAS_CHANGESETS: .*steps.pending.outputs.has_changesets/);
assert.match(release, /needs: \[test, release-preflight\]/);
assert.match(release, /NODE_AUTH_TOKEN: .*needs.release-preflight.outputs.method == 'token' && secrets.NPM_TOKEN \|\| ''/);
assert.match(release, /should_release: .*steps.check_release.outputs.should_release/);
assert.match(release, /published_version: .*steps.publish.outputs.published_version/);
assertIncludesInOrder(release, 'No verified npm identity', 'node scripts/version-and-commit.mjs');
for (const job of jobs.filter(job => job !== release && job !== preflight)) {
  assert.doesNotMatch(job, /secrets.NPM_TOKEN|id-token: write/);
}
for (const job of jobs) {
  const name = job.split(':')[0];
  assert.match(job, /runs-on: ubuntu-24\.04/, name);
  const minutes = Number(job.match(/timeout-minutes: (\d+)/)?.[1]);
  assert.ok(minutes > 0 && minutes <= 30, name);
  if (job !== gate) assert.ok(gate.split('runs-on:')[0].split(/[^a-z-]+/).includes(name), name);
}
assert.match(workflow, /needs\.detect-changes\.outputs\.any-code-changed == 'true'/);
assert.match(workflow, /needs\.detect-changes\.outputs\.workflow-changed == 'true'/);
assert.doesNotMatch(workflow, /needs\.detect-changes\.outputs\.docs-changed == 'true'/);
assert.match(workflow, /node scripts\/check-version\.mjs/);
assert.match(workflow, /node scripts\/validate-changeset\.mjs/);
assert.match(workflow, /node scripts\/check-changesets\.mjs/);
assert.match(workflow, /HAS_CHANGESETS:\s*\$\{\{ steps\.check_changesets\.outputs\.has_changesets \}\}/);
assert.match(workflow, /node scripts\/merge-changesets\.mjs/);
assert.match(workflow, /node scripts\/version-and-commit\.mjs --mode changeset/);
assert.match(workflow, /id-token:\s*write/);
assert.match(workflow, /contents:\s*write/);
assert.match(workflow, /node-version:\s*'24\.x'/);
assert.match(workflow, /registry-url:\s*'https:\/\/registry\.npmjs\.org'/);
assert.match(workflow, /node scripts\/setup-npm\.mjs/);
assert.match(workflow, /node scripts\/check-release-needed\.mjs/);
assert.match(workflow, /node scripts\/publish-to-npm\.mjs/);
assert.match(workflow, /node scripts\/smoke-test-package\.mjs/);
assert.match(workflow, /node scripts\/create-github-release\.mjs/);
assertIncludesInOrder(workflow, 'npm run test:ci', 'node scripts/publish-to-npm.mjs');

for (const script of [
  'scripts/check-file-line-limits.sh',
  'scripts/check-changesets.mjs',
  'scripts/check-mjs-syntax.sh',
  'scripts/check-release-needed.mjs',
  'scripts/check-version.mjs',
  'scripts/changeset-version.mjs',
  'scripts/create-github-release.mjs',
  'scripts/detect-code-changes.mjs',
  'scripts/js-paths.mjs',
  'scripts/merge-changesets.mjs',
  'scripts/package-info.mjs',
  'scripts/publish-to-npm.mjs',
  'scripts/setup-npm.mjs',
  'scripts/smoke-test-package.mjs',
  'scripts/validate-changeset.mjs',
  'scripts/version-and-commit.mjs',
]) {
  assert.equal(existsSync(resolve(rootDir, script)), true, `${script} should exist`);
}

const packageJson = JSON.parse(read('package.json'));
assert.equal(packageJson.bin[packageJson.name], 'gh-pull-all.mjs');
assert.equal(packageJson.publishConfig?.access, 'public');
assert.match(packageJson.engines?.node, />=20\./);
assert.equal(packageJson.scripts['check:syntax'], 'bash scripts/check-mjs-syntax.sh');
assert.equal(packageJson.scripts['check:line-limits'], 'bash scripts/check-file-line-limits.sh');
assert.equal(packageJson.scripts['check:changeset'], 'node scripts/validate-changeset.mjs');
assert.equal(packageJson.scripts['changeset:version'], 'node scripts/changeset-version.mjs');
assert.equal(packageJson.devDependencies?.['@changesets/cli'], '^2.29.7');
assert.equal(packageJson.scripts['test:ci'], 'node tests/test-all.mjs');
assert.ok(packageJson.files.includes('status-display.mjs'), 'published package should include status display module');
assert.ok(packageJson.files.includes('cli-options.mjs'), 'published package should include CLI validation');

assert.equal(existsSync(resolve(rootDir, '.changeset/config.json')), true, 'changeset config should exist');
// Individual changeset files are consumed by the release workflow, so only the
// permanent changeset documentation can be asserted here.
assert.equal(existsSync(resolve(rootDir, '.changeset/README.md')), true, 'changeset documentation should exist');

const readme = read('README.md');
assert.match(readme, /actions\/workflows\/release\.yml\/badge\.svg/);
assert.match(readme, /img\.shields\.io\/github\/v\/release\/link-foundation\/gh-pull-all/);


const { checkPipeline } = await import('../scripts/check-pipeline-status.mjs');
const success = { result: 'success' };
const skipped = { result: 'skipped' };
const docs = {
  audit: success, quality: success, 'version-check': success, test: skipped,
  'detect-changes': { ...success, outputs: {
    'any-code-changed': 'false', 'workflow-changed': 'false',
    'shell-changed': 'false', 'changeset-changed': 'false',
  } },
};
checkPipeline({ audit: success }, 'schedule', false);
checkPipeline(docs, 'pull_request', false);
docs['detect-changes'].outputs['any-code-changed'] = 'true';
assert.throws(() => checkPipeline(docs, 'pull_request', false), /test, changeset-check/);
assert.throws(() => checkPipeline({ audit: success }, 'pull_request', false), /Missing change/);
const full = { ...docs, workflows: success, 'changeset-check': success, test: success };
checkPipeline(full, 'pull_request', false);
checkPipeline(full, 'workflow_dispatch', false);
assert.throws(() => checkPipeline({ ...full, release: skipped }, 'push', true), /release-preflight, release/);
const onMain = outputs => checkPipeline({
  ...full, release: { ...success, outputs }, 'release-preflight': success,
}, 'push', true);
assert.throws(() => onMain({}), /release plan/);
assert.throws(() => onMain({ should_release: 'true' }), /publication/);
assert.throws(() => onMain({ should_release: 'false', published: 'true' }), /publication/);
onMain({ should_release: 'false' });
onMain({ should_release: 'true', published: 'true', published_version: '1.7.0' });
const flags = full['detect-changes'].outputs;
for (const key of Object.keys(flags)) {
  assert.throws(() => checkPipeline({ ...full, 'detect-changes': {
    ...success, outputs: { ...flags, [key]: '' },
  } }, 'pull_request', false), /Missing change/);
}
assert.throws(() => checkPipeline({ ...full, release: skipped, 'release-preflight': { result: 'failure' } },
  'push', true), /release-preflight, release/);
for (const result of ['failure', 'cancelled']) {
  assert.throws(() => checkPipeline({ ...full, extra: { result } }, 'pull_request', false), /extra/);
}
console.log('Release workflow configuration and status rules are valid.');
