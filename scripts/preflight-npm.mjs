import { appendFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { readPackageInfo } from './package-info.mjs';
import { npmRecord } from './release-state.mjs';

const registry = 'https://registry.npmjs.org';

// Never log a URL, header, response body or transport exception from an identity request.
async function request(fetchFn, label, url, token, field, method = 'GET') {
  for (let attempt = 1; ; attempt++) {
    const response = await fetchFn(url, {
      method,
      headers: { authorization: `Bearer ${token}` },
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    const status = response?.status;
    const outcome = status ? `HTTP ${status}` : 'no response';
    if (process.env.GH_PULL_ALL_DEBUG === '1') {
      console.log(`${label} attempt ${attempt}: ${outcome}`);
    }
    if (response?.ok) {
      const body = await response.json().catch(() => null);
      if (typeof body?.[field] !== 'string' || !body[field].trim()) {
        throw new Error(`Invalid authentication response from ${label}.`);
      }
      return body[field];
    }
    if ([401, 403, 404].includes(status)) throw new Error(`${label} rejected (${outcome}).`);
    if (method !== 'GET' || attempt >= 3 || (status && status !== 429 && status < 500)) {
      throw new Error(`${label} status unknown (${outcome}).`);
    }
    await sleep(250 * attempt);
  }
}

async function verifyPublisher(name, env, fetchFn) {
  if (!env.ACTIONS_ID_TOKEN_REQUEST_URL || !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN) {
    throw new Error('Grant id-token: write to the release jobs.');
  }
  const url = new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
  url.searchParams.set('audience', 'npm:registry.npmjs.org');
  const identity = await request(
    fetchFn,
    'GitHub OIDC identity',
    url,
    env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,
    'value'
  );
  const exchange = `${registry}/-/npm/v1/oidc/token/exchange/package/${encodeURIComponent(name)}`;
  await request(fetchFn, 'npm OIDC exchange', exchange, identity, 'token', 'POST');
}

// Match npm publish's preference for OIDC. Export only the method, never credentials.
export async function preflight(name, env = process.env, fetchFn = fetch) {
  try {
    await verifyPublisher(name, env, fetchFn);
    return 'oidc';
  } catch (publisherError) {
    if (!env.NODE_AUTH_TOKEN) throw publisherError;
    try {
      await request(fetchFn, 'NPM_TOKEN whoami', `${registry}/-/whoami`, env.NODE_AUTH_TOKEN, 'username');
    } catch (tokenError) {
      throw new Error(`${publisherError.message} ${tokenError.message}`);
    }
    console.log(`::notice::${publisherError.message} Using verified NPM_TOKEN fallback.`);
    return 'token';
  }
}

export async function releaseAuth(pkg, env = process.env, fetchFn = fetch) {
  // GitHub-only recovery and already complete releases need no npm write access.
  if (env.HAS_CHANGESETS === 'false' && (await npmRecord(pkg, fetchFn))) return 'none';
  return preflight(pkg.name, env, fetchFn);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const method = await releaseAuth(readPackageInfo());
    if (method === 'none') {
      console.log('::notice::No npm upload planned. Skipping npm authentication.');
    } else {
      console.log(
        method === 'oidc' ? 'npm trusted publisher mapping verified.' : 'npm token identity verified.'
      );
      console.log('::notice::Direct npm publish permission can only be confirmed by publishing.');
    }
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `method=${method}\n`);
  } catch (error) {
    console.error(
      `::error::${error.message} If unavailable, retry on main. For a refusal, check the npm trusted publisher for link-foundation/gh-pull-all, workflow release.yml, with npm publish allowed, or renew the granular NPM_TOKEN secret.`
    );
    process.exitCode = 1;
  }
}
