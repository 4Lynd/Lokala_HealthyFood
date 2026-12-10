import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Pesanan Saya',
  robots: {
    index: false,
    follow: false,
  },
};

export default function OrdersLayout({ children }: { children: ReactNode }) {
  return children;
}
