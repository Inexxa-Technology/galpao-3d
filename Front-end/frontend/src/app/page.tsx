'use client';

import localFont from 'next/font/local';
import AppShell from '../components/menu/AppShell';

// Hanken Grotesk servida pelo próprio projeto: não depende de internet.
const fonte = localFont({
  src: '../components/fontes/HankenGrotesk.woff2',
  weight: '100 900',
  display: 'swap',
});

export default function Home() {
  return (
    <div className={fonte.className}>
      <AppShell />
    </div>
  );
}
