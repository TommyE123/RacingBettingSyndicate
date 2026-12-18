// The browser demo (pnpm build:demo, see docs/developer/demo.md) is a static export served from a GitHub Pages
// sub-path, with a mock API in the page instead of the backend.
const demo = process.env.NEXT_PUBLIC_DEMO === 'true';

/** @type {import('next').NextConfig} */
const config = demo
  ? {
      env: { NEXT_PUBLIC_DEMO: 'true' },
      output: 'export',
      basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
      // Pages serves /dashboard/bets/ from dashboard/bets/index.html.
      trailingSlash: true,
      images: { unoptimized: true },
    }
  : {
      // Defined even when unset, so the bundler can see it is false and leave out all the demo code.
      env: { NEXT_PUBLIC_DEMO: 'false' },
      async headers() {
        return [
          {
            // Browsers must always fetch the latest service worker so a new deployment takes over.
            source: '/sw.js',
            headers: [
              { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
              { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
            ],
          },
        ];
      },
    };

export default config;
