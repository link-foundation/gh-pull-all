import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readPackageInfo } from './package-info.mjs';

const pkg = readPackageInfo();
const { bin, files } = JSON.parse(readFileSync('package.json', 'utf8'));
const [archive] = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts']));
const paths = new Set(archive.files.map((file) => file.path));
if (
  bin[pkg.name] !== 'gh-pull-all.mjs' ||
  !files.every((file) => paths.has(file)) ||
  !paths.has(bin[pkg.name])
) {
  throw new Error(
    'Missing package files or invalid CLI bin path. Check package.json and npm pack --dry-run.'
  );
}
console.log(`${archive.filename}: ${archive.size} bytes, ${paths.size} files.`);
if (archive.size > 100 * 1024 * 1024) {
  console.error(archive.files.sort((a, b) => b.size - a.size).slice(0, 5));
  throw new Error('Package exceeds 100 MiB. Remove large files before publishing.');
}
