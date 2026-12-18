// Playwright config for the browser demo's smoke test in e2e-demo/. It serves the built demo (pnpm build:demo,
// then out/) the way GitHub Pages does, so what is tested is exactly what would be deployed.
import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.DEMO_PORT ?? 4173);
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '/RacingBettingSyndicate';

export default defineConfig({
  testDir: './e2e-demo',
  outputDir: './test-results-demo',
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['github']] : [['list']],
  use: {
    // The trailing slash lets tests use relative paths such as 'dashboard/bets/'.
    baseURL: `http://localhost:${port}${basePath}/`,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node e2e-demo/serve.mjs',
    url: `http://localhost:${port}${basePath}/dashboard/`,
    reuseExistingServer: !process.env.CI,
    env: { DEMO_PORT: String(port), NEXT_PUBLIC_BASE_PATH: basePath },
  },
  projects: [{ name: 'demo', use: { ...devices['Desktop Chrome'] } }],
});
