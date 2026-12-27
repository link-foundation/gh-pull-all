// Preload only in the CLI child. Keep real use-m and Octokit, including their
// error handling, but never send these test account requests to GitHub.
const originalFetch = globalThis.fetch
globalThis.fetch = async (input, options) => {
  const url = new URL(input.url ?? input)
  if (url.origin !== 'https://api.github.com') return originalFetch(input, options)

  const status = Number(process.env.FAKE_GITHUB_STATUS)
  if (options?.method !== 'GET' || url.pathname !== process.env.FAKE_GITHUB_PATH) {
    throw new Error(`Unexpected GitHub request to ${url.pathname}`)
  }
  console.error(`[fixture] GET ${url.pathname} -> ${status}`)
  const data = status === 200 ? [] : { message: status === 403 ? 'API rate limit exceeded' : 'Not Found' }
  return Response.json(data, { status })
}
