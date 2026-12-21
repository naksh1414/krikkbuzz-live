import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Nav } from '@krik/shared';
import { SwRegister } from '@/pwa/SwRegister';
import './globals.css';
import './match.css';

export const metadata: Metadata = {
  title: 'Match centre | Krikbuzz Live',
  manifest: '/match/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Krikbuzz', statusBarStyle: 'default' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0b6b3a' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Nav />
        <main className="page">{children}</main>
        <SwRegister />
      </body>
    </html>
  );
}
