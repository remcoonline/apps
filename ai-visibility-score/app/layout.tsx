import type { Metadata, Viewport } from 'next';
import { messages } from '@/lib/i18n';
import './globals.css';

const t = messages.en;

export const metadata: Metadata = {
  title: t.meta.title,
  description: t.meta.description,
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://aileadfinders.com'),
  openGraph: { title: t.meta.title, description: t.meta.description, type: 'website', siteName: 'AI Lead Finders' },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#1e3a8a',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
