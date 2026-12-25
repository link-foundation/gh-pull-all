#!/usr/bin/env node

import { getPrComparison, getPrChanges, isTrustedReleasePr } from './pr-comparison.mjs';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { getChangesetDir, getJsRoot, parseJsRootConfig } from './js-paths.mjs';
import { parseChangeset, readPackageInfo } from './package-info.mjs';

function getAddedChangesets(changesetDir) {
  const local = process.env.ALLOW_LOCAL_CHANGESET_SCAN === 'true';
  if (local && !process.env.GITHUB_ACTIONS && !process.env.CI) {
    return existsSync(changesetDir)
      ? readdirSync(changesetDir).filter((file) => file.endsWith('.md') && file !== 'README.md')
      : [];
  }
  const prefix = changesetDir.replace(/^\.\//, '') + '/';
  return getPrChanges(getPrComparison())
    .filter(({ status, path }) => status === 'A' && path.startsWith(prefix))
    .map(({ path }) => path.slice(prefix.length))
    .filter((file) => /^[^/]+\.md$/.test(file) && file !== 'README.md');
}

if (isTrustedReleasePr()) {
  console.log('Skipping changeset validation for the release bot.');
  process.exit(0);
}

try {
  const jsRoot = getJsRoot({ jsRoot: parseJsRootConfig(), verbose: true });
  const changesetDir = getChangesetDir({ jsRoot });
  const { name: packageName } = readPackageInfo({ jsRoot });
  const addedChangesets = getAddedChangesets(changesetDir);

  console.log(`Package: ${packageName}`);
  console.log(`Found ${addedChangesets.length} added changeset file(s).`);
  addedChangesets.forEach((file) => console.log(`  - ${file}`));

  if (addedChangesets.length === 0) {
    console.error("::error::No changeset found. Add one with 'npm run changeset'.");
    process.exit(1);
  }

  if (addedChangesets.length > 1) {
    console.error('::error::Multiple changesets found. Keep exactly one changeset per PR.');
    process.exit(1);
  }

  const result = parseChangeset(readFileSync(join(changesetDir, addedChangesets[0]), 'utf8'), packageName);
  console.log('Changeset validation passed.');
  console.log(`Type: ${result.type}`);
} catch (error) {
  console.error(`::error::${error.message}`);
  if (process.env.DEBUG) {
    console.error(error.stack);
  }
  process.exit(1);
}
