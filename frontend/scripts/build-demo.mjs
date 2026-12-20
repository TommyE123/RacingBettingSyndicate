// Builds the browser demo (see docs/developer/demo.md): a static export of the UI with a mock API, written to
// out/. Next.js cannot export a route handler that proxies to a server, so the /api proxy route is moved aside
// for the build and always put back, even if the build fails.

import { spawnSync } from 'node:child_process';
import { existsSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiRoute = path.join(root, 'src', 'app', 'api');
// Outside src/app, or Next.js would still find the route there.
const aside = path.join(root, '.api-aside');

if (existsSync(aside)) {
  console.error(`${aside} exists: a previous demo build was interrupted. Move it back to src/app/api first.`);
  process.exit(1);
}

// Ctrl-C reaches this process too, and would end it while it waits for the build, before the route is put back.
// Ignoring the signals here lets the build child stop on its own and the finally block below always run.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {});
}

renameSync(apiRoute, aside);
let status = 1;
try {
  const result = spawnSync('pnpm', ['exec', 'next', 'build'], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      NEXT_PUBLIC_DEMO: 'true',
      NEXT_PUBLIC_BASE_PATH: process.env.NEXT_PUBLIC_BASE_PATH ?? '/RacingBettingSyndicate',
    },
  });
  status = result.status ?? 1;
} finally {
  renameSync(aside, apiRoute);
  // The demo's build cache would otherwise be mistaken for a normal build's (tsc reads .next/types).
  rmSync(path.join(root, '.next'), { force: true, recursive: true });
}
process.exit(status);
