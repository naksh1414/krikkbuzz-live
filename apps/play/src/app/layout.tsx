import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Nav } from '@krik/shared';
import './globals.css';
import './play.css';

export const metadata: Metadata = { title: 'Predict | Krikbuzz Live' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0b6b3a' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Nav />
        <main className="page">{children}</main>
      </body>
    </html>
  );
}
