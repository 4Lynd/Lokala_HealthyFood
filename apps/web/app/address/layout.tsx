import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Alamat Pengantaran',
  robots: {
    index: false,
    follow: false,
  },
};

export default function AddressLayout({ children }: { children: ReactNode }) {
  return children;
}
