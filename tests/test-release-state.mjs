import assert from 'node:assert/strict';
import { githubReleaseExists, npmRecord, publishAndVerify, releasePlan } from '../scripts/release-state.mjs';

const pkg = { name: 'gh-pull-all', version: '1.6.1' };
const record = { ...pkg, gitHead: 'a'.repeat(40) };
const missing = async () => new Response(null, { status: 404 });
const available = async () => Response.json(record);
const offline = async () => { throw new Error('offline'); };
assert.equal(await npmRecord(pkg, missing), null);
assert.deepEqual(await npmRecord(pkg, available), record);
for (const status of [401, 403, 429, 503]) {
  const failed = async () => new Response(null, { status });
  await assert.rejects(npmRecord(pkg, failed), new RegExp(String(status)));
  await assert.rejects(githubReleaseExists(pkg.version, failed), new RegExp(String(status)));
}
for (const body of [null, {}, { ...record, version: '1.6.0' }, { ...record, name: 'other' }]) {
  await assert.rejects(npmRecord(pkg, async () => Response.json(body)));
}
assert.equal(await githubReleaseExists(pkg.version, missing), false);
for (const draft of [true, false]) {
  assert.equal(await githubReleaseExists(pkg.version, async () =>
    Response.json({ tag_name: 'v1.6.1', draft, prerelease: false })), !draft);
}
const npm = async () => record;
const github = async () => false;
for (const pending of [true, false]) {
  assert.deepEqual(await releasePlan(pkg, pending, { npm, github }), {
    recover_version: pkg.version, recover_commit: record.gitHead,
    should_release: pending, skip_bump: false,
  });
  await assert.rejects(releasePlan(pkg, pending, { npm, github: offline }), /offline/);
}
assert.equal((await releasePlan(pkg, false, { npm, github: async () => true })).should_release, false);
assert.equal((await releasePlan(pkg, false, { npm: async () => null })).skip_bump, true);

const noWrite = () => assert.fail('Unexpected publish');
await assert.rejects(publishAndVerify(pkg, noWrite, { lookup: offline }), /offline/);
assert.deepEqual(await publishAndVerify(pkg, noWrite, { lookup: npm }), { alreadyPublished: true });
await assert.rejects(publishAndVerify(pkg, () => ({ status: 1, stderr: 'E403' }), {
  lookup: async () => null,
}), /npm publish failed/);

// Replay the 249 s incident and a longer propagation delay with a fake clock.
// A staged version and an accepted publish both require independent proof.
for (const lag of [249000, 874000]) {
  for (const status of [0, 1]) {
    let time = 0;
    let writes = 0;
    const result = await publishAndVerify(pkg, () => {
      writes++;
      return { status, stderr: status ? 'E409 Cannot publish over previously staged version' : '' };
    }, {
      lookup: async () => {
        if (time === 2000) throw new Error('transient outage');
        return time >= lag ? record : null;
      },
      wait: async ms => { time += ms; }, now: () => time, log: () => {},
    });
    assert.equal(writes, 1);
    assert.equal(result.alreadyPublished, status === 1);
    assert.ok(time >= lag && time < lag + 30000);
  }
}
for (const unknown of [true, false]) {
  let time = 0;
  let writes = 0;
  await assert.rejects(publishAndVerify(pkg, () => {
    writes++;
    return { status: 0 };
  }, {
    lookup: async () => unknown && writes ? offline() : null,
    wait: async ms => { time += ms; }, now: () => time, log: () => {}, budgetMs: 3000,
  }), unknown ? /unknown/ : /404/);
  assert.equal(time, 3000);
  assert.equal(writes, 1);
}
let reads = 0;
assert.deepEqual(await npmRecord(pkg, async () => {
  reads++;
  if (reads === 1) return new Response('{');
  if (reads === 2) return new Response(null, { status: 503 });
  return available();
}), record);
assert.equal(reads, 3);
await assert.rejects(releasePlan(pkg, true, { npm: async () => pkg, github }), /gitHead/);
await assert.rejects(githubReleaseExists(pkg.version, available), /Unexpected GitHub/);

const { preflight } = await import('../scripts/preflight-npm.mjs');
const oidc = {
  ACTIONS_ID_TOKEN_REQUEST_URL: 'https://example.test/identity?existing=1',
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'fixture',
};
await assert.rejects(preflight(pkg.name, {}), /id-token/);
await assert.rejects(preflight(pkg.name, oidc, missing), /404/);
await assert.rejects(preflight(pkg.name, oidc, available), /Invalid authentication response/);
assert.match(await preflight(pkg.name, { NODE_AUTH_TOKEN: 'fixture' }, async url => {
  assert.equal(url, 'https://registry.npmjs.org/-/whoami');
  return Response.json({ username: 'test' });
}), /identity verified/);
assert.match(await preflight(pkg.name, oidc, async (url, options) => {
  if (options.method === 'GET') {
    assert.equal(url.searchParams.get('audience'), 'npm:registry.npmjs.org');
    assert.equal(url.searchParams.get('existing'), '1');
    return Response.json({ value: 'identity' });
  }
  assert.equal(options.method, 'POST');
  assert.equal(options.headers.authorization, 'Bearer identity');
  assert.equal(url, 'https://registry.npmjs.org/-/npm/v1/oidc/token/exchange/package/gh-pull-all');
  return Response.json({ token: 'discarded' }, { status: 201 });
}), /mapping verified/);

console.log('Release planning, preflight and bounded npm verification passed.');
