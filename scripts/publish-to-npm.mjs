#!/usr/bin/env node

import { appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { readPackageInfo } from './package-info.mjs';
import { publishAndVerify } from './release-state.mjs';

const pkg = readPackageInfo();
const { alreadyPublished } = await publishAndVerify(pkg, () => {
  const result = spawnSync('npm', ['publish', '--access', 'public', '--provenance'], {
    encoding: 'utf8',
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  return result;
});

for (const line of [
  'published=true',
  `published_version=${pkg.version}`,
  `already_published=${alreadyPublished}`,
]) {
  console.log(line);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${line}\n`);
}
