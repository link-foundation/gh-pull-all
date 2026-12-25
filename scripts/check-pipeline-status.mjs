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
      if (code) required.push('test');
      if (code || changed('changeset')) required.push('changeset-check');
      if (changed('workflow') || changed('shell')) required.push('workflows');
      if (!code) console.log('::notice::Package tests skipped because there are no code changes.');
    } else {
      required.push('workflows', 'test');
    }
  }
  if (publish) required.push('release-preflight', 'release');

  const failed = Object.keys(jobs).filter((job) => !['success', 'skipped'].includes(jobs[job].result));
  const missing = required.filter((job) => jobs[job]?.result !== 'success');
  const problems = new Set([...failed, ...missing]);
  if (problems.size) throw new Error(`Required checks did not pass: ${[...problems].join(', ')}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const jobs = JSON.parse(process.env.RESULTS);
  for (const [name, job] of Object.entries(jobs)) console.log(`${name} = ${job.result}`);
  checkPipeline(jobs, process.env.GITHUB_EVENT_NAME, process.env.PUBLISH === 'true');
}
