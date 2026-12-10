import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { siteContent } from '@/content/site';
import './globals.css';
import { AppProviders } from './providers';

export const metadata: Metadata = {
  metadataBase: new URL(siteContent.seo.siteUrl),
  title: {
    default: siteContent.seo.title,
    template: siteContent.seo.titleTemplate,
  },
  description: siteContent.seo.description,
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: siteContent.seo.locale,
    url: siteContent.seo.siteUrl,
    siteName: siteContent.seo.siteName,
    title: siteContent.seo.title,
    description: siteContent.seo.description,
  },
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html lang="id">
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
