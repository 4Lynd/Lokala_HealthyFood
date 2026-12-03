export const metadata = {
  title: 'Lokala',
  description: 'Market Food - Healthy Food Subscription',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}