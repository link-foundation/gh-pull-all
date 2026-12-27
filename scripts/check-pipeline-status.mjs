import { pathToFileURL } from 'node:url';

export function checkPipeline(jobs, event, publish) {
  const required = ['audit'];
  if (event !== 'schedule') {
    required.push('detect-changes', 'quality');
    if (event === 'pull_request') {
      required.push('version-check');
      const changed = (kind) => {
        const flag = jobs['detect-changes']?.outputs?.[`${kind}-changed`];
        if (!['true', 'false'].includes(flag)) throw new Error(`Missing change detection result for ${kind}`);
        return flag === 'true';
      };
      const code = changed('any-code');
      const changeset = changed('changeset');
      const workflow = changed('workflow');
      const shell = changed('shell');
      if (code) required.push('test');
      if (code || changeset) required.push('changeset-check');
      if (workflow || shell) required.push('workflows');
      if (!code && jobs.test?.result === 'skipped') {
        console.log('::notice::Package tests skipped because there are no code changes.');
      }
    } else {
      required.push('workflows', 'test');
    }
  }
  if (publish) required.push('release-preflight', 'release');

  const failed = Object.keys(jobs).filter((job) => !['success', 'skipped'].includes(jobs[job].result));
  const missing = required.filter((job) => jobs[job]?.result !== 'success');
  const problems = new Set([...failed, ...missing]);
  if (problems.size) {
    const skipped = missing.filter((name) => jobs[name]?.result === 'skipped');
    if (skipped.length && failed.length) {
      console.log(
        `::notice::Skipped required jobs (${skipped.join(', ')}) after unsuccessful checks (${failed.join(', ')}).`
      );
    }
    throw new Error(`Required checks did not pass: ${[...problems].join(', ')}`);
  }
  if (publish) {
    const { should_release, published, published_version } = jobs.release.outputs || {};
    if (!['true', 'false'].includes(should_release)) throw new Error('Missing release plan.');
    if (
      should_release === 'true' ? published !== 'true' || !published_version : published || published_version
    ) {
      throw new Error('npm publication evidence does not match the release plan.');
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const jobs = JSON.parse(process.env.RESULTS);
  for (const [name, job] of Object.entries(jobs)) console.log(`${name} = ${job.result}`);
  try {
    checkPipeline(jobs, process.env.GITHUB_EVENT_NAME, process.env.PUBLISH === 'true');
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  }
}
