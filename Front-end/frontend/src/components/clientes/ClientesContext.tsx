'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { CLIENTES_MOCK } from './mock';
import type { Ambiente, Cliente, TipoAmbiente } from './tipos';
import type { CredenciaisIon } from './ionapi';

export interface DadosCliente { id?: number; nome: string; cnpj: string; ativo: boolean }
export interface DadosAmbiente {
  id?: number;
  tipo: TipoAmbiente;
  companhiaLn: string;
  ativo: boolean;
  // Só quando um .ionapi novo foi enviado.
  credenciais?: CredenciaisIon;
}

interface Valor {
  clientes: Cliente[];
  salvarCliente: (d: DadosCliente) => void;
  salvarAmbiente: (clienteId: number, d: DadosAmbiente) => void;
}

const Contexto = createContext<Valor | null>(null);

export function ClientesProvider({ children }: { children: ReactNode }) {
  const [clientes, setClientes] = useState<Cliente[]>(CLIENTES_MOCK);

  const proximoIdAmbiente = (lista: Cliente[]) =>
    Math.max(0, ...lista.flatMap((c) => c.ambientes.map((a) => a.id))) + 1;

  const valor: Valor = {
    clientes,
    salvarCliente: (d) =>
      setClientes((lista) =>
        d.id !== undefined
          ? lista.map((c) => (c.id === d.id ? { ...c, nome: d.nome, cnpj: d.cnpj, ativo: d.ativo } : c))
          : [...lista, { id: Math.max(0, ...lista.map((c) => c.id)) + 1, nome: d.nome, cnpj: d.cnpj, ativo: d.ativo, ambientes: [] }]
      ),
    salvarAmbiente: (clienteId, d) =>
      setClientes((lista) =>
        lista.map((c) => {
          if (c.id !== clienteId) return c;
          if (d.id !== undefined) {
            return {
              ...c,
              ambientes: c.ambientes.map((a) =>
                a.id === d.id
                  ? { ...a, companhiaLn: d.companhiaLn, ativo: d.ativo, ...d.credenciais }
                  : a
              ),
            };
          }
          const novo: Ambiente = {
            id: proximoIdAmbiente(lista),
            tipo: d.tipo,
            companhiaLn: d.companhiaLn,
            ativo: d.ativo,
            ...d.credenciais!,
          };
          return { ...c, ambientes: [...c.ambientes, novo] };
        })
      ),
  };

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useClientes() {
  const v = useContext(Contexto);
  if (!v) throw new Error('useClientes fora do ClientesProvider');
  return v;
}
