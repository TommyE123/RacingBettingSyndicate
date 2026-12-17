// Checks, before Playwright starts, that the stack at UI_E2E_BASE_URL is up and that the test
// admin can sign in, so run.sh can tell a setup failure (exit 3) from failing tests. The
// password comes from the environment, never the command line. Exit 2 means nothing answered,
// exit 1 means the admin could not sign in.
const { UI_E2E_BASE_URL: baseUrl, UI_E2E_ADMIN_USERNAME: username, UI_E2E_ADMIN_PASSWORD: password } = process.env;

try {
  const response = await fetch(new URL('/api/auth/login', baseUrl), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
    // A host that drops packets would otherwise hang for minutes; a timeout counts as unreachable.
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    console.error(`Signing in as ${username} returned HTTP ${response.status}`);
    process.exitCode = 1;
  }
} catch (error) {
  const cause = error.cause?.code ?? error.cause?.errors?.[0]?.code ?? error.message;
  console.error(`Could not reach ${baseUrl}: ${cause}`);
  process.exitCode = 2;
}
