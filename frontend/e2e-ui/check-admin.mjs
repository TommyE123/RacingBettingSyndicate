// Checks, before Playwright starts, that the stack at UI_E2E_BASE_URL is up and that the test
// admin can sign in, so run.sh can tell a setup failure (exit 3) from failing tests. The
// password comes from the environment, never the command line. Exit 2 means nothing answered,
// exit 1 means the sign-in failed or the account is not an administrator (a member signs in
// fine, but the suite could not create its test data with it).
const { UI_E2E_BASE_URL: baseUrl, UI_E2E_ADMIN_USERNAME: username, UI_E2E_ADMIN_PASSWORD: password } = process.env;

try {
  const response = await fetch(new URL('/api/auth/login', baseUrl), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
    // A host that drops packets would otherwise hang for minutes; a timeout counts as unreachable.
    signal: AbortSignal.timeout(15_000),
  });
  if (response.ok) {
    const user = await response.json().catch(() => null);
    if (user?.role !== 'admin') {
      console.error(`${username} signed in but is not an administrator (role: ${user?.role ?? 'unknown'})`);
      process.exitCode = 1;
    }
  } else {
    console.error(`Signing in as ${username} returned HTTP ${response.status}`);
    process.exitCode = 1;
  }
} catch (error) {
  const cause = error.cause?.code ?? error.cause?.errors?.[0]?.code ?? error.message;
  console.error(`Could not reach ${baseUrl}: ${cause}`);
  process.exitCode = 2;
}
