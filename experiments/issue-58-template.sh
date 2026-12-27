#!/usr/bin/env bash
# Run against a checkout of the JS template with its offline curl fixture.
set -eu
cd "${1:?Supply the template checkout directory}"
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
