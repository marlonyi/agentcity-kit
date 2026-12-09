import type { ReactNode } from 'react';
import '@xyflow/react/dist/style.css';

export const metadata = {
  title: 'AgentCity — AC-01 Control Console',
  description: 'Local-first telemetry console and control room for coding agents',
};

const FONT_VARS = `:root {
  --font-space-grotesk: "Space Grotesk", system-ui, -apple-system, sans-serif;
  --font-jakarta: "Plus Jakarta Sans", system-ui, -apple-system, sans-serif;
  --font-jetbrains: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" data-ac-theme="light" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap"
        />
        <style>{FONT_VARS}</style>
      </head>
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
