import type { Metadata } from 'next';
import { AppShell } from '@/components/AppShell';
import './globals.css';

export const metadata: Metadata = {
  title: 'Echo Music — Feel Every Note',
  description:
    'Emotional, ambient, high-comfort music player with adaptive mood visuals, One UI wavy seek bar, synced lyrics, Music Flow, Spotify import, and AI playlists.',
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
