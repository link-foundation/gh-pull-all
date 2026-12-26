#!/usr/bin/env node

import { appendFileSync } from 'node:fs';
import { readPackageInfo } from './package-info.mjs';
import { releasePlan } from './release-state.mjs';

const pkg = readPackageInfo();
console.log(`Checking release state of ${pkg.name}@${pkg.version}`);
const plan = await releasePlan(pkg, process.env.HAS_CHANGESETS === 'true');
for (const [key, value] of Object.entries(plan)) {
  console.log(`${key}=${value}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
}
if (!plan.should_release && !plan.recover_version) {
  console.log('::notice::No changesets and both npm and GitHub releases are present.');
}
