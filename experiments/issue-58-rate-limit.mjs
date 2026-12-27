// Run with NODE_OPTIONS="--import=$PWD/experiments/issue-58-rate-limit.mjs" using
// an absolute path, since the test runner changes directories for child suites.
const originalFetch = globalThis.fetch
globalThis.fetch = async (input, options) => {
  const url = new URL(input.url ?? input)
  if (url.origin !== 'https://api.github.com') return originalFetch(input, options)
  console.error(`Injected HTTP 403 for ${url.pathname}`)
  return Response.json({ message: 'API rate limit exceeded' }, { status: 403 })
}
