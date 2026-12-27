import assert from 'node:assert/strict';
import { preflight, releaseAuth } from '../scripts/preflight-npm.mjs';

const name = 'gh-pull-all';
const both = {
  NODE_AUTH_TOKEN: 'unused-bootstrap',
  ACTIONS_ID_TOKEN_REQUEST_URL: 'https://example.test/identity?existing=1',
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'request-fixture',
};
const refuse = (status) => new Response(null, { status });
const calls = [];
function registry(exchange, whoami = refuse(401)) {
  return async (url, options) => {
    const path = new URL(url).pathname;
    calls.push(path);
    assert.equal(options.redirect, 'error');
    if (path === '/identity') {
      assert.equal(options.headers.authorization, 'Bearer request-fixture');
      return Response.json({ value: 'identity-fixture' });
    }
    if (path === '/-/whoami') {
      assert.equal(options.headers.authorization, 'Bearer unused-bootstrap');
      return whoami;
    }
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.authorization, 'Bearer identity-fixture');
    return exchange;
  };
}

const exchangePath = '/-/npm/v1/oidc/token/exchange/package/gh-pull-all';
// Main had a configured but rejected token. It must never veto working OIDC.
const success = Response.json({ token: 'discard-fixture' }, { status: 201 });
assert.equal(await preflight(name, both, registry(success)), 'oidc');
assert.deepEqual(calls, ['/identity', exchangePath]);

calls.length = 0;
assert.equal(
  await preflight(name, both, registry(refuse(404), Response.json({ username: 'user' }))),
  'token'
);
assert.deepEqual(calls, ['/identity', exchangePath, '/-/whoami']);
await assert.rejects(preflight(name, both, registry(refuse(403))), /exchange.*403.*NPM_TOKEN.*401/);
for (const body of [{ token: ' ' }, {}, { token: 42 }]) {
  await assert.rejects(
    preflight(name, both, registry(Response.json(body))),
    /Invalid authentication response/
  );
}
for (const username of [' ', {}, false]) {
  await assert.rejects(
    preflight(name, { NODE_AUTH_TOKEN: 'fixture' }, async () => Response.json({ username })),
    /Invalid authentication response/
  );
}
await assert.rejects(
  preflight(name, both, async () => {
    throw new Error('do not expose request-fixture');
  }),
  (error) => /unknown/.test(error.message) && !/fixture/.test(error.message)
);
await assert.rejects(
  preflight(name, { NODE_AUTH_TOKEN: 'fixture' }, async () => refuse(429)),
  /unknown.*429/
);
const pkg = { name, version: '1.6.1' };
const noChanges = { ...both, HAS_CHANGESETS: 'false' };
assert.equal(
  await releaseAuth(pkg, noChanges, async (url) => {
    assert.match(url, /gh-pull-all\/1\.6\.1/);
    return Response.json(pkg);
  }),
  'none'
);
await assert.rejects(
  releaseAuth(pkg, noChanges, async () => refuse(403)),
  /HTTP 403/
);
let reads = 0;
assert.equal(
  await releaseAuth(pkg, noChanges, async (url, options) => {
    if (!options.method) return refuse(404);
    if (options.method === 'GET') return ++reads === 1 ? refuse(503) : Response.json({ value: 'fixture' });
    return Response.json({ token: 'fixture' });
  }),
  'oidc'
);
assert.equal(reads, 2);
console.log('npm preflight prefers OIDC, validates fallback and rejects unverifiable identities.');
