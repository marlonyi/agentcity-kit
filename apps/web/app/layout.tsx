import type { ReactNode } from 'react';

export const metadata = { title: 'AgentCity', description: 'Control room for coding agents' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body style={{ margin: 0, background: '#0d1117' }}>{children}</body>
    </html>
  );
}
