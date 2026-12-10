import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Lengkapi Data Diri',
  robots: {
    index: false,
    follow: false,
  },
};

export default function CompleteProfileLayout({ children }: { children: ReactNode }) {
  return children;
}
