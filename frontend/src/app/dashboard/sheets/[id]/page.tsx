import * as React from 'react';
import type { Metadata } from 'next';

import { config } from '@/config';
import { DEMO_MAX_SHEET_ID, staticIds } from '@/lib/demo';
import { SheetDetailView } from '@/components/sheets/sheet-detail-view';

export const metadata = { title: `Bet sheet | ${config.site.name}` } satisfies Metadata;

// Only the browser demo (a static export) builds these pages ahead of time. A normal build must not export this at
// all: even an empty list would make Next.js cache a page for every id anyone requests.
export const generateStaticParams =
  process.env.NEXT_PUBLIC_DEMO === 'true' ? (): { id: string }[] => staticIds(DEMO_MAX_SHEET_ID) : undefined;

export default function Page(): React.JSX.Element {
  return <SheetDetailView />;
}
