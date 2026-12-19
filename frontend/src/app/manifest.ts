import type { MetadataRoute } from 'next';

import { config } from '@/config';
import { BASE_PATH } from '@/lib/demo';

// Served at /manifest.webmanifest. Lets browsers install the site as an app (see README "Installing the app").
// A static export (the browser demo) needs this to be generated at build time.
export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: `${BASE_PATH}/`,
    name: config.site.name,
    short_name: config.site.shortName,
    description: config.site.description,
    start_url: `${BASE_PATH}/dashboard`,
    scope: `${BASE_PATH}/`,
    display: 'standalone',
    orientation: 'any',
    theme_color: config.site.themeColor,
    background_color: config.site.backgroundColor,
    icons: [
      { src: `${BASE_PATH}/icons/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `${BASE_PATH}/icons/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `${BASE_PATH}/icons/icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
