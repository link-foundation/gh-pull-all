#!/usr/bin/env bash
set -euo pipefail

git ls-files -z --cached --others --exclude-standard '*.mjs' '*.js' '*.cjs' '*.sh' '.githooks/*' |
while IFS= read -r -d '' file; do
  [[ -f "$file" ]] || continue
  echo "Checking syntax: $file"
  case "$file" in
    *.sh|.githooks/*) bash -n "$file" ;;
    *) node --check "$file" ;;
  esac
done
