'use client';

import { useState, type ReactNode } from 'react';
import { Icone } from './icones';
import { caminhoAte, type ItemMenu } from './menuConfig';
import estilos from './MenuLateral.module.css';

interface Props {
  itens: ItemMenu[];
  ativoId: string | null;
  colapsado: boolean;
  onAlternarColapso: () => void;
  onSelecionar: (item: ItemMenu) => void;
  // Área fixa no fim do menu (some quando colapsado).
  rodape?: ReactNode;
  // Versão compacta do rodapé, exibida com o menu colapsado.
  rodapeColapsado?: ReactNode;
}

export default function MenuLateral({
  itens,
  ativoId,
  colapsado,
  onAlternarColapso,
  onSelecionar,
  rodape,
  rodapeColapsado,
}: Props) {
  const [busca, setBusca] = useState('');
  // Começa com os pais do item ativo abertos.
  const [abertos, setAbertos] = useState<Set<string>>(
    () => new Set(ativoId ? caminhoAte(itens, ativoId) ?? [] : [])
  );

  const alternar = (id: string) =>
    setAbertos((atual) => {
      const novo = new Set(atual);
      if (!novo.delete(id)) novo.add(id);
      return novo;
    });

  const termo = busca.trim().toLowerCase();

  // Com busca ativa, mantém só ramos que casam e abre todos.
  function filtrar(lista: ItemMenu[]): ItemMenu[] {
    if (!termo) return lista;
    return lista.flatMap((item) => {
      const filhos = item.filhos ? filtrar(item.filhos) : [];
      if (item.rotulo.toLowerCase().includes(termo)) return [item];
      return filhos.length ? [{ ...item, filhos }] : [];
    });
  }

  function renderizar(lista: ItemMenu[], nivel: number) {
    return (
      <ul className={estilos.lista} role={nivel === 0 ? 'tree' : 'group'}>
        {lista.map((item) => {
          const pai = Boolean(item.filhos?.length);
          const aberto = termo ? true : abertos.has(item.id);

          return (
            <li
              key={item.id}
              role="treeitem"
              aria-expanded={pai ? aberto : undefined}
              className={pai && aberto ? estilos.grupoAberto : undefined}
            >
              <button
                type="button"
                className={`${estilos.linha} ${item.id === ativoId ? estilos.ativo : ''}`}
                style={{ paddingLeft: 10 + nivel * 12 }}
                title={item.rotulo}
                onClick={() => {
                  if (pai) alternar(item.id);
                  // Agrupadores só expandem; o resto abre a tela.
                  if (item.produto || !pai) onSelecionar(item);
                }}
              >
                <span className={estilos.icone} aria-hidden>
                  {item.icone ? (
                    <Icone nome={item.icone} tamanho={16} />
                  ) : pai ? (
                    aberto ? '−' : '+'
                  ) : (
                    '•'
                  )}
                </span>
                <span className={estilos.rotulo}>{item.rotulo}</span>
                {pai && item.icone && (
                  <span className={`${estilos.seta} ${aberto ? estilos.seta_aberta : ''}`} aria-hidden>
                    ›
                  </span>
                )}
              </button>
              {pai && aberto ? renderizar(item.filhos!, nivel + 1) : null}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <nav
      className={`${estilos.menu} ${colapsado ? estilos.colapsado : ''}`}
      aria-label="Menu principal"
    >
      <div className={estilos.topo}>
        <button
          type="button"
          className={estilos.hamburguer}
          onClick={onAlternarColapso}
          aria-label={colapsado ? 'Expandir menu' : 'Recolher menu'}
          aria-expanded={!colapsado}
        >
          ☰
        </button>
        {!colapsado && (
          <input
            className={estilos.busca}
            type="search"
            placeholder="Buscar"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        )}
      </div>

      {colapsado ? (
        // Colapsado: só os ícones dos menus pais; clicar expande o menu.
        <ul className={estilos.lista}>
          {itens.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={estilos.soIcone}
                title={item.rotulo}
                onClick={() => {
                  onAlternarColapso();
                  setAbertos((a) => new Set(a).add(item.id));
                }}
              >
                {item.icone ? <Icone nome={item.icone} /> : item.rotulo[0]}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className={estilos.corpo}>{renderizar(filtrar(itens), 0)}</div>
      )}

      {colapsado && rodapeColapsado && <div className={estilos.rodapeCompacto}>{rodapeColapsado}</div>}
      {!colapsado && rodape && <div className={estilos.rodape}>{rodape}</div>}
    </nav>
  );
}
