import { setTimeout as sleep } from 'node:timers/promises';

// A read failure is not evidence that it is safe to publish. Never submit
// another write to find out whether an accepted publication has landed.
async function readRecord(url, headers, fetchFn) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetchFn(url, {
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 404) return null;
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status} from ${new URL(url).host}`);
        error.transient = response.status === 429 || response.status >= 500;
        throw error;
      }
      const record = await response.json();
      if (!record) throw new Error('Empty registry response');
      return record;
    } catch (error) {
      // Only retry reads, including truncated JSON and temporary network failures.
      const transient = error.transient || ['SyntaxError', 'TimeoutError', 'TypeError'].includes(error.name);
      if (!transient || attempt >= 3) throw error;
      if (process.env.GH_PULL_ALL_DEBUG === '1') console.log(`Read ${attempt} failed: ${error.message}`);
      await sleep(250 * 2 ** (attempt - 1));
    }
  }
}

export async function npmRecord({ name, version }, fetchFn = fetch) {
  const registry =
    process.env.NPM_CONFIG_REGISTRY || process.env.npm_config_registry || 'https://registry.npmjs.org';
  const url = `${registry.replace(/\/+$/, '')}/${encodeURIComponent(name)}/${encodeURIComponent(version)}?cache-bust=${Date.now()}`;
  const record = await readRecord(url, { 'cache-control': 'no-cache', accept: 'application/json' }, fetchFn);
  if (record !== null && (record.name !== name || record.version !== version)) {
    throw new Error(`Unexpected npm metadata for ${name}@${version}`);
  }
  return record;
}

export async function githubReleaseExists(version, fetchFn = fetch) {
  const tag = `v${version}`;
  const repo = process.env.GITHUB_REPOSITORY || 'link-foundation/gh-pull-all';
  const url = `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`;
  const headers = { accept: 'application/vnd.github+json' };
  if (process.env.GH_TOKEN) headers.authorization = `Bearer ${process.env.GH_TOKEN}`;
  const release = await readRecord(url, headers, fetchFn);
  if (release === null) return false;
  if (
    release.tag_name !== tag ||
    typeof release.draft !== 'boolean' ||
    typeof release.prerelease !== 'boolean'
  ) {
    throw new Error(`Unexpected GitHub release metadata for ${tag}`);
  }
  return !release.draft && !release.prerelease;
}

export async function releasePlan(
  pkg,
  hasChangesets,
  { npm = npmRecord, github = githubReleaseExists } = {}
) {
  const published = await npm(pkg);
  const missingRelease = published && !(await github(pkg.version));
  // Complete the previous release before consuming a new changeset. Use the
  // published commit, even if main has advanced since the upload.
  if (missingRelease && !/^[a-f0-9]{40}$/.test(published.gitHead || '')) {
    throw new Error(`Cannot recover v${pkg.version} without npm gitHead metadata.`);
  }
  return {
    should_release: hasChangesets || !published,
    skip_bump: !hasChangesets && !published,
    recover_version: missingRelease ? pkg.version : '',
    recover_commit: missingRelease ? published.gitHead : '',
  };
}

export async function publishAndVerify(
  pkg,
  publish,
  { lookup = npmRecord, wait = sleep, now = Date.now, log = console.log, budgetMs = 25 * 60 * 1000 } = {}
) {
  const spec = `${pkg.name}@${pkg.version}`;
  if (await lookup(pkg)) return { alreadyPublished: true };
  const result = publish();
  if (result.error) throw result.error;
  const conflict =
    result.status !== 0 &&
    /EPUBLISHCONFLICT|previously (?:staged|published) version|already published/i.test(result.stderr);
  if (result.status !== 0 && !conflict) {
    throw new Error(
      `npm publish failed for ${spec} (exit ${result.status ?? result.signal}). Check npm trusted publishing for release.yml or the bootstrap token.`
    );
  }

  const start = now();
  let delay = 2000;
  let reason;
  for (let attempt = 1; ; attempt++) {
    try {
      if (await lookup(pkg)) {
        log(`Verified ${spec} after ${now() - start}ms (${attempt} reads).`);
        return { alreadyPublished: conflict };
      }
      reason = 'HTTP 404, still awaiting registry visibility';
    } catch (error) {
      reason = `registry state unknown (${error.message})`;
      if (process.env.GH_PULL_ALL_DEBUG === '1') log(error.stack);
    }
    const elapsed = now() - start;
    log(`${spec} read ${attempt} at ${elapsed}ms: ${reason}`);
    if (elapsed >= budgetMs) {
      throw new Error(
        `Could not verify ${spec}: ${reason}. Check npm and rerun release.yml on main to resume.`
      );
    }
    await wait(Math.min(delay, budgetMs - elapsed));
    delay = Math.min(30000, delay * 2);
  }
}
