// The public browser demo (see docs/developer/demo.md). It is a build-time switch: `pnpm build:demo` sets
// NEXT_PUBLIC_DEMO, and the normal build never includes any demo code.

export const IS_DEMO = process.env.NEXT_PUBLIC_DEMO === 'true';

// The GitHub Pages sub-path the demo is served from, e.g. "/RacingBettingSyndicate". Empty otherwise.
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

// A file in public/, for places Next.js does not add the base path itself (plain <img src>, the manifest).
export function publicPath(path: string): string {
  return `${BASE_PATH}${path}`;
}

// Sheet photos come from the backend. The demo has no uploads, so every sheet shows the same fictional picture.
export function sheetImageUrl(sheetId: number): string {
  return IS_DEMO ? publicPath('/demo/sheet.svg') : `/api/sheets/${sheetId}/image`;
}

// Where the demo remembers which user the visitor is viewing as. It is per browser tab and survives a reload,
// while the sample data itself starts again on every reload.
export const DEMO_ROLE_KEY = 'rbs-demo-role';

// Static export needs every dynamic route listed at build time: the sample records are numbered 1 to `max`.
export function staticIds(max: number): { id: string }[] {
  return IS_DEMO ? Array.from({ length: max }, (_, index) => ({ id: String(index + 1) })) : [];
}

// Highest ids the demo has pages for. Slips the visitor adds count up from the sample ones.
export const DEMO_MAX_SLIP_ID = 300;
export const DEMO_MAX_SHEET_ID = 30;
export const DEMO_MAX_COMPETITION_ID = 3;
