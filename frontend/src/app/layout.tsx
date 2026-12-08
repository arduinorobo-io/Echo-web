import type { Metadata, Viewport } from 'next';
import { AppShell } from '@/components/AppShell';
import { APP_NAME, APP_TAGLINE } from '@/config/brand';
import './globals.css';

export const metadata: Metadata = {
  title: `${APP_NAME} — Feel Every Note`,
  description: APP_TAGLINE,
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/icon-192.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: APP_NAME,
  },
};

export const viewport: Viewport = {
  themeColor: '#09090b',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
