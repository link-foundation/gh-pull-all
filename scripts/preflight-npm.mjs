import { readPackageInfo } from './package-info.mjs';
import { pathToFileURL } from 'node:url';

const registry = 'https://registry.npmjs.org';

async function request(fetchFn, url, token, field, method = 'GET') {
  const response = await fetchFn(url, {
    method,
    headers: { authorization: `Bearer ${token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  const source = new URL(url).host;
  if (!response.ok) throw new Error(`${source} returned HTTP ${response.status}.`);
  const body = await response.json().catch(() => null);
  if (!body || typeof body[field] !== 'string' || !body[field]) {
    throw new Error(`Invalid authentication response from ${source}.`);
  }
  return body[field];
}

// Check only the path npm will use. Discard the result without exporting it.
// An identity check cannot prove the package allows direct publication.
export async function preflight(name, env = process.env, fetchFn = fetch) {
  const { NODE_AUTH_TOKEN, ACTIONS_ID_TOKEN_REQUEST_URL, ACTIONS_ID_TOKEN_REQUEST_TOKEN } = env;
  if (NODE_AUTH_TOKEN) {
    await request(fetchFn, `${registry}/-/whoami`, NODE_AUTH_TOKEN, 'username');
    return 'npm token identity verified';
  }
  if (!ACTIONS_ID_TOKEN_REQUEST_URL || !ACTIONS_ID_TOKEN_REQUEST_TOKEN) {
    throw new Error('Grant id-token write to the release job.');
  }
  const url = new URL(ACTIONS_ID_TOKEN_REQUEST_URL);
  url.searchParams.set('audience', 'npm:registry.npmjs.org');
  const identity = await request(fetchFn, url, ACTIONS_ID_TOKEN_REQUEST_TOKEN, 'value');
  const exchange = `${registry}/-/npm/v1/oidc/token/exchange/package/${encodeURIComponent(name)}`;
  await request(fetchFn, exchange, identity, 'token', 'POST');
  return 'npm trusted publisher mapping verified';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(await preflight(readPackageInfo().name));
  } catch (error) {
    console.error(
      `::error::${error.message} Check the npm trusted publisher for release.yml or renew NPM_TOKEN if configured.`
    );
    process.exitCode = 1;
  }
}
