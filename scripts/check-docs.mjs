import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';

const readme = readFileSync('README.md', 'utf8').split(/\r?\n/);
for (const section of ['Quick Start', 'Installation', 'Usage', 'Testing', 'License']) {
  if (!readme.includes(`## ${section}`)) throw new Error(`Missing README section: ${section}`);
}
for (const file of ['CHANGELOG.md', 'LICENSE', '.changeset/README.md']) {
  if (!existsSync(file)) throw new Error(`Missing ${file}`);
}
const files = execFileSync('git', ['ls-files', '-z', '*.md'], { encoding: 'utf8' });
for (const file of files.split('\0').filter(Boolean)) {
  const contents = readFileSync(file, 'utf8').replace(/```[^]*?```/g, '');
  for (const [, href] of contents.matchAll(/\]\(([^\s)#?]+)/g)) {
    if (/^[a-z]+:|^\/\//i.test(href)) continue;
    if (!existsSync(resolve(dirname(file), decodeURIComponent(href)))) {
      throw new Error(`Broken local link in ${file}: ${href}`);
    }
  }
}
