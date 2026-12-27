In [454b633](https://github.com/link-foundation/js-ai-driven-development-pipeline-template/blob/454b633e495d842b9911106d26b712f3a43e50f6/scripts/preflight-credentials.sh#L169-L204), check_npm probes the bootstrap secret even after a successful package exchange. An old optional secret blocks the normal trusted publishing path. This also affects both release jobs gated by preflight. A similar token-first problem affected [gh-pull-all](https://github.com/link-foundation/gh-pull-all/issues/58).

## Offline reproduction

From the template root, use its existing curl stub. No live credentials or registry writes are needed.

```bash
test -x tests/fixtures/preflight-stub/curl
fixtures=$(mktemp -d)
trap 'rm -rf "$fixtures"' EXIT
echo 200 > "$fixtures/oidc_status"
echo '{"value":"private-fixture-jwt"}' > "$fixtures/oidc.json"
echo 201 > "$fixtures/exchange_status"
echo '{"token":"fixture"}' > "$fixtures/exchange.json"
echo 401 > "$fixtures/whoami_status"
env -i PATH="$PWD/tests/fixtures/preflight-stub:$PATH" PREFLIGHT_MODE=release \
  PREFLIGHT_FIXTURE_DIR="$fixtures" NPM_TOKEN=fixture \
  ACTIONS_ID_TOKEN_REQUEST_URL=https://token.actions.githubusercontent.com \
  ACTIONS_ID_TOKEN_REQUEST_TOKEN=fixture bash scripts/preflight-credentials.sh
```

The script reports a verified mapping, then fails with 1 verified, 1 failed, 0 unknown and exit 1. Expected exit 0 with the direct publish permission notice. A successful exchange cannot establish the separate permission to publish directly.

## Workaround and suggested fix

After checking npm's trusted publisher and allowed actions, remove the unused bootstrap NPM_TOKEN secret. If bootstrapping is required, configure a valid granular token.

Have check_npm_oidc return an explicit success status only for a validated package exchange and return from check_npm on that outcome. Keep the Docker checks independent. Verify the bootstrap token when needed and pass it only to publish steps using that fallback. Fail release mode if neither path verifies. Add the case above to the preflight fixture tests along with both paths rejected. See [npm CLI OIDC selection](https://github.com/npm/cli/blob/v11.21.3/lib/utils/oidc.js) and [trusted publishers](https://docs.npmjs.com/trusted-publishers/).
