'use client';

import localFont from 'next/font/local';
import LoginMock from '../../components/login/LoginMock';

const fonte = localFont({
  src: '../../components/fontes/HankenGrotesk.woff2',
  weight: '100 900',
  display: 'swap',
});

export default function Login() {
  return (
    <div className={fonte.className}>
      <LoginMock />
    </div>
  );
}
