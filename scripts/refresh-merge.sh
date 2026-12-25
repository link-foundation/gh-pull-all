#!/usr/bin/env bash
set -euo pipefail
# Full checkout fetches the latest base as well as the event merge commit.
if [[ "${GITHUB_EVENT_NAME:-}" == pull_request ]]; then
  base="refs/remotes/origin/$GITHUB_BASE_REF"
  git -c user.name='github-actions[bot]' -c user.email='github-actions[bot]@users.noreply.github.com' \
    merge --no-edit "$base" || {
      echo '::error::Cannot validate a fresh merge. Update the PR with its base branch.'
      exit 1
    }
fi
