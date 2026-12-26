#!/usr/bin/env bash
set -euo pipefail

npm run check:syntax
npm run check:line-limits
npm run lint
npm run format:check
node scripts/check-package.mjs
# Git's inventory includes force-added evidence ignored by normal globs.
git ls-files -z | xargs -0 -r npx --yes --package=secretlint@14.0.0 secretlint --no-gitignore --no-glob --
