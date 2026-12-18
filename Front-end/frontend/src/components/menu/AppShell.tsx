'use client';

import { useEffect, useMemo, useState } from 'react';
import MenuLateral from './MenuLateral';
import { MENU, acharItem, filtrarMenu, primeiroProduto } from './menuConfig';
import { PRODUTOS } from '../produtos/registro';
import { ClientesProvider } from '../clientes/ClientesContext';
import { UsuariosProvider, useUsuarios } from '../usuarios/UsuariosContext';
import { ROTULO_PERFIL } from '../usuarios/tipos';
import estilos from './AppShell.module.css';

const CHAVE_COLAPSO = 'menu-lateral:colapsado';

function Shell() {
  const { atual, ambienteAtual, sair } = useUsuarios();
  const [colapsado, setColapsado] = useState(false);
  const [escolhidoId, setEscolhidoId] = useState<string | null>(
    () => primeiroProduto(MENU)?.id ?? null
  );

  // localStorage só existe no cliente: lê depois da montagem.
  useEffect(() => {
    try {
      setColapsado(localStorage.getItem(CHAVE_COLAPSO) === '1');
    } catch {}
  }, []);

  // O menu mostra só o que o usuário atual pode ver.
  const menu = useMemo(() => filtrarMenu(MENU, atual), [atual]);

  // Se a tela escolhida deixou de ser visível (troca de usuário, permissão
  // removida), cai para a primeira tela disponível.
  const ativo =
    (escolhidoId && acharItem(menu, escolhidoId)) || primeiroProduto(menu);
  const Produto = ativo?.produto ? PRODUTOS[ativo.produto] : null;

  return (
    <div className={estilos.shell}>
      <MenuLateral
        itens={menu}
        ativoId={ativo?.id ?? null}
        colapsado={colapsado}
        onAlternarColapso={() => {
          localStorage.setItem(CHAVE_COLAPSO, colapsado ? '0' : '1');
          setColapsado(!colapsado);
        }}
        onSelecionar={(item) => setEscolhidoId(item.id)}
        rodape={
          <div className={estilos.sessao}>
            <strong>{atual.nome}</strong>
            <span>{ROTULO_PERFIL[atual.perfil]} · {ambienteAtual}</span>
          </div>
        }
      />
      <button type="button" className={estilos.sair} onClick={sair} title={`Sair (${atual.nome})`} aria-label="Sair">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <path d="M16 17l5-5-5-5M21 12H9" />
        </svg>
      </button>
      <main className={estilos.conteudo}>
        {Produto ? (
          <Produto />
        ) : (
          <div className={estilos.vazio}>
            <h2>{ativo?.rotulo ?? 'Nenhum acesso disponível'}</h2>
            <p>
              {ativo
                ? 'Nenhum produto integrado a este item ainda.'
                : 'Peça a um administrador para liberar acessos para você.'}
            </p>
          </div>
        )}
      </main>
    </div>
  );
}

export default function AppShell() {
  return (
    <ClientesProvider>
      <UsuariosProvider>
        <Shell />
      </UsuariosProvider>
    </ClientesProvider>
  );
}
