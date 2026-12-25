#!/usr/bin/env node

import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { getChangesetDir, getJsRoot, parseJsRootConfig } from './js-paths.mjs';
import { parseChangeset, readPackageInfo } from './package-info.mjs';

function setOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
  }
  console.log(`${name}=${value}`);
}

function countChangesets(changesetDir, packageName) {
  if (!existsSync(changesetDir)) return 0;
  let count = 0;
  for (const file of readdirSync(changesetDir)) {
    if (!file.endsWith('.md') || file === 'README.md') continue;
    const content = readFileSync(join(changesetDir, file), 'utf8');
    if (!content.startsWith('---')) continue;
    parseChangeset(content, packageName);
    count++;
  }
  return count;
}

const jsRoot = getJsRoot({ jsRoot: parseJsRootConfig(), verbose: true });
const changesetDir = getChangesetDir({ jsRoot });
const { name: packageName } = readPackageInfo({ jsRoot });
const changesetCount = countChangesets(changesetDir, packageName);

console.log(`Package: ${packageName}`);
console.log(`Changeset directory: ${changesetDir}`);
console.log(`Found ${changesetCount} changeset file(s).`);

setOutput('has_changesets', changesetCount > 0 ? 'true' : 'false');
setOutput('changeset_count', String(changesetCount));
