'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { USUARIOS_MOCK } from './mock';
import { limparSessao, lerSessao, ROTULO_AMBIENTE_LOGIN, type Ambiente } from './sessao';
import type { Usuario } from './tipos';

interface Valor {
  usuarios: Usuario[];
  // Usuário logado (sessão mock).
  atual: Usuario;
  ambienteAtual: string;
  sair: () => void;
  salvar: (u: Omit<Usuario, 'id'> & { id?: number }) => void;
  alternarAtivo: (id: number) => void;
}

const Contexto = createContext<Valor | null>(null);

// Só renderiza os filhos com alguém logado; sem sessão, vai para /login.
export function UsuariosProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [usuarios, setUsuarios] = useState<Usuario[]>(USUARIOS_MOCK);
  const [sessao, setSessao] = useState<{ id: number; ambiente: Ambiente } | null>(null);
  const [carregado, setCarregado] = useState(false);

  // localStorage só existe no cliente.
  useEffect(() => {
    const s = lerSessao();
    const existe = s && USUARIOS_MOCK.some((u) => u.id === s.usuarioId && u.ativo);
    if (existe) setSessao({ id: s.usuarioId, ambiente: s.ambiente });
    else {
      limparSessao();
      router.replace('/login');
    }
    setCarregado(true);
  }, [router]);

  const atual = usuarios.find((u) => u.id === sessao?.id);
  if (!carregado || !atual || !sessao) return null;

  const valor: Valor = {
    usuarios,
    atual,
    ambienteAtual: ROTULO_AMBIENTE_LOGIN[sessao.ambiente],
    sair: () => {
      limparSessao();
      router.replace('/login');
    },
    salvar: (dados) =>
      setUsuarios((lista) =>
        dados.id !== undefined
          ? lista.map((u) => (u.id === dados.id ? { ...u, ...dados, id: u.id } : u))
          : [...lista, { ...dados, id: Math.max(0, ...lista.map((u) => u.id)) + 1 }]
      ),
    alternarAtivo: (id) =>
      setUsuarios((lista) => lista.map((u) => (u.id === id ? { ...u, ativo: !u.ativo } : u))),
  };

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useUsuarios() {
  const v = useContext(Contexto);
  if (!v) throw new Error('useUsuarios fora do UsuariosProvider');
  return v;
}
