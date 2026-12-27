# Why main stopped before testing gh-pull-all

[Issue 58](https://github.com/link-foundation/gh-pull-all/issues/58) identified [run 51956017359](https://github.com/link-foundation/gh-pull-all/actions/runs/51956017359). [PR 59](https://github.com/link-foundation/gh-pull-all/pull/59) fixes the selection of the npm identity and the conditions that made the failure look like a test problem. The [issue snapshot](issues-58.json) and adjacent JSON files record the initial discussion. There were no comments, reviews, inline findings or required sub-issues at intake.

## Sequence and evidence

Times are UTC. The `main-*.log.gz` files contain the complete output of `gh run view --log`. Line numbers refer to decompressed files. The [job timeline](run.json), [annotations](annotations.json), [main runs](main-runs.json) and [merged PRs](related-pulls.json) identify the revisions.

| When | Observation | Interpretation |
| --- | --- | --- |
| June 25, 2026 | [Issue 40](https://github.com/link-foundation/gh-pull-all/issues/40) recorded a [trusted publisher](../../../../../../docs/case-studies/issue-40/trusted-publishing-settings.png) for this repository, workflow release.yml and npm publish. | The historical setting is evidence of intent. It cannot prove the current authorization. |
| November 6 | [Run 42170956541](../../../52/pulls/53/checks-42170956541.log) accepted 1.6.1 but timed out waiting for registry visibility. The [version document](registry.json) attributes it to a GitHub trusted publisher and a1111b8. | [PR 53](https://github.com/link-foundation/gh-pull-all/pull/53) added recovery, publication verification and the first identity preflight. The [read-only plan](live-plan.txt) still selects that commit for the missing GitHub release. |
| December 26, 00:07:39–00:14:26 | PR 53 merged as 0a85008. [Run 51868627467](main-51868627467.log.gz) lines 677–680 show a masked token followed by HTTP 401. Lines 1738 and 1746 show the aggregate failure. | This is the first main run with the new preflight. The failure predates PR 55. |
| 13:42:30–13:43:05 | PR 55 merged as 8d2dc5f. [Run 51956017359](main-51956017359.log.gz) started three seconds later. Lines 864–874 show the probe, configured token, 401 and exit 1. | The [original code](https://github.com/link-foundation/gh-pull-all/blob/8d2dc5f/scripts/preflight-npm.mjs#L24-L37) unconditionally called whoami when NODE_AUTH_TOKEN was nonempty. That branch never reached the OIDC exchange. The response cannot distinguish expiration, revocation or another rejection. |
| 13:43:15–26 | Lines 1654–1667 show four successful jobs, a failed preflight and skipped test and release jobs. Line 1675 records the final exit. | The [test job](https://github.com/link-foundation/gh-pull-all/blob/8d2dc5f/.github/workflows/release.yml#L185-L194) depended on every preflight result. No package tests ran. The aggregate failure correctly blocked a release. The three failure annotations trace back to a single rejection. Neither log has a workflow warning, npm warning or Node deprecation. |
| 23:50:16 onward | Issue 58 opened, followed by PR 59. [Offline reproduction](preflight-before.txt) returns the same 401 even when the mock accepts OIDC. | A rejected optional token could veto working trust. Whether a live exchange would have worked that day is unknown. |
| December 27, 00:16:07–00:22:29 | PR 57 merged as 12c8d53 during review. [Run 52030247739](main-52030247739.log.gz) lines 874–877 repeat the masked token and HTTP 401. Lines 1662–1667 show preflight failure and skipped tests and release. | The same failure recurred with the unchanged main workflow. Merged the new base into PR 59, refreshed the comparison and rehearsed all four changesets together. |

## Requirements, alternatives and verification

| Request | Decision and check |
| --- | --- |
| Investigate all reported failures and remove false negatives | Renewing or deleting the secret could unblock one run but would leave the precedence bug. Follow [npm publish](https://github.com/npm/cli/blob/v11.21.3/lib/commands/publish.js#L145-L154) and its [OIDC helper](https://github.com/npm/cli/blob/v11.21.3/lib/utils/oidc.js) by requesting a GitHub identity and exchanging it for this package first. Only verify and supply the bootstrap token if needed. Discard the exchanged token. The publisher obtains a fresh credential. [Preflight tests](../../../../../../tests/test-npm-preflight.mjs) cover both paths and failures, including a stale secret and valid OIDC. |
| Preserve genuine errors and avoid misleading warnings | Only an npm upload needs npm credentials. Check the exact public version on a run without changesets. Recheck the plan after acquiring the writer slot and fail before versioning if an upload now lacks a verified method. Tests run independently of authentication. Keep release and pipeline status red on failure and explain the skipped job. Bound read retries, never replay an exchange, distinguish unknown responses from rejections and reject blank or malformed fields. Set the repository variable GH_PULL_ALL_DEBUG to 1 for method labels, attempt numbers and statuses. No headers, response bodies or tokens are needed. |
| Identify false passes throughout CI | [The old detector](detector-before.txt) missed a script without an extension. Compare the cumulative integrated tree with the first parent, widen missing history to all tracked paths, and test unknown inputs by default. Preserve documentation and genuine placeholder exemptions. Route all tracked shell edits to ShellCheck even outside production code. [The old gate](gate-before.txt) accepted a successful job without a release plan. Require each routing flag, required jobs, and publication evidence consistent with the plan. Workflow tests also check runner and action pins, dependencies and job budgets. |
| Compare both complete trees and reuse applicable practices | [Inventory](comparison.tsv), [CI content differences](ci-diffstat.tsv) and scope review below. Follow the template's stable filename order for pending changesets. [Reversed timestamps](changesets-before.txt) reproduced non-repeatable output. [Rehearsal](rehearsal.txt) combined the four changesets into 1.7.0, updated the lock and CLI fallback, and verified the 13-file package. |
| Report common problems upstream | The template checks the fallback even after a successful exchange. Its [own offline fixture](template-probe.txt) produced 1 verified, 1 failed, exit 1. [Template issue 394](https://github.com/link-foundation/js-ai-driven-development-pipeline-template/issues/394) contains the [reproduction, workaround and suggested code change](template-report.md). No npm service defect is established by a rejected token. |
| Apply the CI guide in one PR, including shell | The table below maps all 17 sections. [Six focused suites](focused.txt) and [lock audit](audit.json) cover the changes. [Current Actions checks](https://github.com/link-foundation/gh-pull-all/pull/59/checks) exercise both PR tiers. A patch changeset participates in the repository's normal release. No credentials are granted to PR checks. |

## File comparison and CI review

The inventory compares all 464 tracked files at 12c8d53, 584 at [template 454b633](https://github.com/link-foundation/js-ai-driven-development-pipeline-template/tree/454b633e495d842b9911106d26b712f3a43e50f6) and 507 at f6c99b6 after integrating PR 57. Of the 28 paths shared at baseline, 27 differ. The diffstat covers 125 distinct CI paths, including every workflow, action, hook and script in both trees. To repeat the comparison from the implementation revision, run `python3 experiments/issue-58-compare.py /path/to/template 12c8d53 f6c99b6` with the template checked out at the revision above. Run `bash experiments/issue-58-template.sh /path/to/template` for the upstream reproduction.

| [Hive Mind CI guide](https://github.com/link-assistant/hive-mind/blob/e77820aea1fd382d4010a8e39187dda1e7440ffb/docs/CI-CD-BEST-PRACTICES.md) | Template practices and local application |
| --- | --- |
| 1, 5, 7 | Use the template's detect-code-changes, fresh merge and time budgets in release.yml. The guide's synchronize and ready_for_review tiers preserve fast and full checks. Checkout fetches full history, refresh-merge merges the current remote base, and all main pushes run complete checks regardless of earlier failures. The single package needs no workspace graph. |
| 2–4, 8 | check-file-line-limits caps code, Markdown and workflows at 1,500 lines. check-quality combines syntax checks, Oxlint with warnings denied, Prettier for release tooling and package inspection. The opt-in Git hook runs the same checks. The CLI has Node and Bun coverage. The template Deno, example and desktop suites have no corresponding runtime here. |
| 6, 9, 10 | Version and changeset guards use merge bases and verified release actors. [Changesets](https://github.com/changesets/changesets) handles the bump. Keep the existing push and checks-only manual modes, independent full runs, serialized main writer, guarded Git retries, public install and GitHub release at the published commit. The release workflow filename is part of npm trust. Separate instant bumps and automated version PRs would conflict with the single changeset policy. |
| 11–12 | Secretlint checks the tracked tree. check-docs validates local Markdown targets, required sections and release documents. The template links workflow's remote archive probes would make historical evidence depend on remote availability. Keep local links deterministic. |
| 13 | The example-app, javascript-first-example and javascript-first-gate workflows, Pages, Docker Hub, Buildx and artifact transport actions serve products absent here. The Gitpod development environment has no CI image publication target. |
| 14–15 | Workflows and npm-lock-audit checks run inside release.yml. Use pinned Ubuntu, Docker [actionlint](https://github.com/rhysd/actionlint), ShellCheck, [zizmor](https://docs.zizmor.sh/) annotations and weekly plus per-run high-level audit of the sole lockfile. The security workflow's external code-scanning state, dependency graph and stored analyses have no local inputs. No new repository write permissions or administrative settings are needed. |
| 16–17 | Use [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/), native fetch with explicit response validation, bounded reads, package size checks and anonymous installation. A successful exchange verifies the mapping only. The separate allowed action must include npm publish. On refusal verify the repository, release.yml and allowed action in npm, or replace the bootstrap secret with a granular token allowed to publish. Resume via **publish** on current main. Keep the final status exhaustive. The template rerun-unacquired workflow requires Actions write access and cannot repair a registry refusal. Manual reruns preserve least privilege. |

## Repeat locally

Run `npm ci --ignore-scripts --no-audit`, `npm run check:quality`, `node scripts/check-docs.mjs` and `npm audit --package-lock-only --audit-level=high`. For the regression suite run the following from the project root.

```sh
node tests/test-all.mjs test-npm-preflight.mjs test-release-workflow.mjs test-release-state.mjs test-detect-code-changes.mjs test-changesets.mjs test-version-and-commit.mjs
```

The first preflight case supplies both identities, returns HTTP 401 to whoami and HTTP 201 to the package exchange. The old probe exits before the exchange. The fixed probe verifies the mapping without calling whoami. To inspect the release plan without writing anything, run `HAS_CHANGESETS=true node scripts/check-release-needed.mjs`. For the rehearsal, use a disposable checkout, install locked dependencies, then run `node scripts/merge-changesets.mjs`, `npm run changeset:version` and `node scripts/check-package.mjs`. A live main-only exchange, publication and release creation are outside PR validation.

The [first PR run](pr-52028172327.log.gz) at 3c86adc was superseded by the next push. GitHub retained logs for the five completed checks. The workflow lint job was cancelled in the queue and had no log. The remaining jobs had no runner output either. The next [synchronize run](pr-52028856458.log.gz) was also superseded while the [full run](pr-52028860693.log.gz) passed. Before PR 57 landed, both [fast](pr-52029045709.log.gz) and [full](pr-52029046197.log.gz) runs on aedb2de passed with 45 and 47 Node suites respectively, plus 13 Bun tests each. The PR links to the final checks after integrating PR 57.

## December 27 follow-up on the Test and Pipeline Status failures

The [fast](pr-52031155339.log.gz) and [full](pr-52031155117.log.gz) checks both passed at 4fe1b8e. At 00:55:09 the session archive commit 6fdb65a changed only development logs. The next [run](https://github.com/link-foundation/gh-pull-all/actions/runs/52034543867) started at 00:55:20. See the [run list](pr-runs.json), [jobs](run-52034543867.json), [log](pr-52034543867.log.gz) and [restart notice](issues-59-comments.json).

| UTC | Evidence in the decompressed log |
| --- | --- |
| 01:02:49 | Lines 2141–2146 and 2151–2156 report missing user message mismatches at test-concurrent-processing.mjs lines 80 and 126. The expected failure status and thread settings had already matched. |
| 01:03:10 | Lines 2257–2262 report the same mismatch at test-parallel.mjs line 106. |
| 01:03:53 | Lines 2399–2407 report 2 of 46 suites failed and the test command exited 1. |
| 01:04:06 | Lines 2637–2638 show Pipeline Status correctly propagating the failed test. Retain this gate. |

Both suites asked the live service for nonexistent users, bypassing the local fixtures in the runner. They required the 404 message even though authentication, availability or request limits could change the response. GitHub [documents](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) 60 requests per hour for anonymous access and 403 or 429 on exhaustion. The runner did not capture the response, so the historical HTTP status is unknown. An [injected 403](403-before.log.gz) reproduces the false failure. The concurrent suite also lost a child completion event while waiting to terminate it early.

To compare, copy [the fault injector](../../../../../../experiments/issue-58-rate-limit.mjs) into the same path in a checkout of 6fdb65a and run these commands there and in the fixed checkout.

```sh
(
  bin=$(mktemp -d)
  trap 'rm -rf "$bin"' EXIT
  ln -s /bin/false "$bin/gh"
  export PATH="$bin:$PATH" GH_TOKEN='' GITHUB_TOKEN=''
  export NODE_OPTIONS="--import=$PWD/experiments/issue-58-rate-limit.mjs"
  node tests/test-all.mjs test-concurrent-processing.mjs test-parallel.mjs
)
```

| Risk or requirement | Solution and evidence |
| --- | --- |
| False failures on account checks and false passes on arbitrary errors | Keep the real CLI and Octokit. Provide controlled GitHub responses in a child preload and require the expected route, status, exit and output. Exercise 403 separately from 404. Complete successful requests with an empty result and verify the summary. [Eight focused suites](403-after.log.gz) passed with the injected failure still enabled. The CLI can report status via GH_PULL_ALL_DEBUG=1 without logging credentials. |
| Choosing a replacement for live account requests | [Octokit request](https://github.com/octokit/request.js) supports custom fetch implementations. A process-local fetch fixture needs no production hook or extra dependency. [Undici MockAgent](https://github.com/nodejs/undici/blob/main/docs/docs/api/MockAgent.md) is another option. Retrying account requests would preserve rate and login dependencies. No service or library defect was established. |
| Tests duplicating production logic | Use the actual option validation and truncation code in [Bun](bun.log.gz), and exercise the parser and standalone version in [Node](options.log.gz). Include cli-options.mjs in the npm package. Use the real renderer, local Git remotes and subprocesses for ordering, status windows, conflicts and switching branches. |
| Missing assertions and swallowed child failures | Check each integration phase, thread count, error summary, dirty working files and final branches. The [initial integration probe](real.log.gz) exposed an outdated assumption that untracked files prevent switching. Use a tracked edit to exercise the guard and separately check that untracked content survives. [Six suites](integration.log.gz) passed including the slow integration and branch-switch cases. |
