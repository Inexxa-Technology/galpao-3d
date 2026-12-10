'use client';

import { SyntheticEvent, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const router = useRouter();

  async function entrar(e: SyntheticEvent) {
    e.preventDefault();

    try {
      const resposta = await fetch('http://localhost:3001/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const dados = await resposta.json();

      if (!resposta.ok) {
        alert(dados.erro);
        return;
      }

      localStorage.setItem('token', dados.token);
      router.push('/');
    } catch {
      alert('Servidor indisponível.');
    }
  }

  return (
    <form onSubmit={entrar} className="m-auto flex w-80 flex-col gap-3">
      <h1 className="text-2xl font-bold">Faça seu login</h1>

      <input
        type="email"
        placeholder="E-mail"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="rounded border p-2"
      />

      <input
        type="password"
        placeholder="Senha"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="rounded border p-2"
      />

      <button type="submit" className="rounded bg-white p-2 font-bold text-black">
        Entrar
      </button>
    </form>
  );
}
