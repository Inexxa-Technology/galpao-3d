'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { USUARIOS_MOCK } from '../usuarios/mock';
import {
  gravarSessao,
  lerSessao,
  ROTULO_AMBIENTE_LOGIN,
  type Ambiente,
} from '../usuarios/sessao';
import estilos from './LoginMock.module.css';

// Senha única do login mock. Em produção a senha é conferida no backend.
const SENHA_MOCK = '12345678';
// Credenciais pré-preenchidas e exibidas na tela (temporário).
const EMAIL_FIXO = 'marina@inexxa.com.br';
const AMBIENTES = Object.keys(ROTULO_AMBIENTE_LOGIN) as Ambiente[];

export default function LoginMock() {
  const router = useRouter();
  const [email, setEmail] = useState(EMAIL_FIXO);
  const [senha, setSenha] = useState(SENHA_MOCK);
  const [ambiente, setAmbiente] = useState<Ambiente>('Production');
  const [erro, setErro] = useState('');

  // Já logado: vai direto para o sistema.
  useEffect(() => {
    if (lerSessao()) router.replace('/');
  }, [router]);

  function entrar(e: React.FormEvent) {
    e.preventDefault();
    const usuario = USUARIOS_MOCK.find(
      (u) => u.email.toLowerCase() === email.trim().toLowerCase()
    );
    // Mesma mensagem para e-mail ou senha errados, como no sistema real.
    if (!usuario || senha !== SENHA_MOCK) return setErro('E-mail ou senha inválidos.');
    if (!usuario.ativo) return setErro('Usuário inativo. Procure um administrador.');
    gravarSessao({ usuarioId: usuario.id, ambiente });
    router.replace('/');
  }

  return (
    <main className={estilos.pagina}>
      <form className={estilos.cartao} onSubmit={entrar}>
        <h1>Entrar</h1>
        {erro && <div className={estilos.erro} role="alert">{erro}</div>}

        <label>
          E-mail
          <input
            type="email"
            value={email}
            autoComplete="username"
            autoFocus
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Senha
          <input
            type="password"
            value={senha}
            autoComplete="current-password"
            onChange={(e) => setSenha(e.target.value)}
          />
        </label>
        <label>
          Ambiente
          <select value={ambiente} onChange={(e) => setAmbiente(e.target.value as Ambiente)}>
            {AMBIENTES.map((a) => (
              <option key={a} value={a}>{ROTULO_AMBIENTE_LOGIN[a]}</option>
            ))}
          </select>
        </label>

        <button type="submit" disabled={!email.trim() || !senha}>Entrar</button>

        <p className={estilos.fixo}>
          Acesso de teste: <code>{EMAIL_FIXO}</code> / <code>{SENHA_MOCK}</code> (superadmin)
        </p>

        <details className={estilos.dica}>
          <summary>Outros usuários de teste</summary>
          <ul>
            {USUARIOS_MOCK.map((u) => (
              <li key={u.id}>
                <button type="button" onClick={() => { setEmail(u.email); setSenha(SENHA_MOCK); setErro(''); }}>
                  {u.email}
                </button>
                {!u.ativo && ' (inativo)'}
              </li>
            ))}
          </ul>
        </details>
      </form>
    </main>
  );
}
