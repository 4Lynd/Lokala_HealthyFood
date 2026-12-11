import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ChefShell } from '@/components/chef-shell';

export const metadata: Metadata = {
  title: 'Dapur Chef',
  robots: {
    index: false,
    follow: false,
  },
};

export default function ChefLayout({ children }: { children: ReactNode }) {
  return <ChefShell>{children}</ChefShell>;
}
