'use client';

import { useMemo, useState, type ReactNode } from 'react';
import type { Unidade } from '../services/unidadesService';
import base from './Galpao3D.module.css';
import estilos from './PainelAnalitico.module.css';

type Aba = 'lista' | 'estoque';

type Linha = {
  huid: string;
  pai: string;
  armazem: string;
  item: string;
  grupo: string;
  quantidade: number;
  unidade: string;
  local: string;
  prateleira: string;
  nivel: string;
  posicao: string;
  lote: string;
  sfst: number;
};

// Quantas linhas desenhar no máximo (armazéns grandes têm milhares de caixas).
const LIMITE_LINHAS = 1000;

function normalizar(valor: unknown) {
  return String(valor ?? '')
    .toLocaleLowerCase()
    .replace(/[\s\-_./]/g, '');
}

function temEndereco(l: Linha) {
  return (
    l.prateleira !== '' &&
    l.prateleira !== '0' &&
    l.nivel !== '' &&
    l.posicao !== ''
  );
}

function enderecoTexto(l: Linha) {
  return temEndereco(l) ? `${l.prateleira} · N${l.nivel} · P${l.posicao}` : '—';
}

const numeroBR = (v: number) => v.toLocaleString('pt-BR');

type Coluna = {
  chave: string;
  titulo: string;
  tipo: 'texto' | 'num';
  valor: (l: Linha) => string | number;
  classe?: string;
};

const COLUNAS: Coluna[] = [
  { chave: 'huid', titulo: 'Und. Gestão', tipo: 'texto', valor: (l) => l.huid },
  { chave: 'armazem', titulo: 'Armazém', tipo: 'texto', valor: (l) => l.armazem },
  { chave: 'item', titulo: 'Item', tipo: 'texto', valor: (l) => l.item },
  { chave: 'grupo', titulo: 'Grupo', tipo: 'texto', valor: (l) => l.grupo },
  { chave: 'quantidade', titulo: 'Qtd', tipo: 'num', valor: (l) => l.quantidade, classe: estilos.num },
  { chave: 'unidade', titulo: 'Un.', tipo: 'texto', valor: (l) => l.unidade },
  { chave: 'local', titulo: 'Local', tipo: 'texto', valor: (l) => l.local },
  { chave: 'endereco', titulo: 'Endereço', tipo: 'texto', valor: (l) => enderecoTexto(l) },
  { chave: 'lote', titulo: 'Lote', tipo: 'texto', valor: (l) => l.lote },
  { chave: 'pai', titulo: 'Und. Pai', tipo: 'texto', valor: (l) => l.pai },
];

export default function PainelAnalitico({
  unidades,
  navegacao,
}: {
  unidades: Unidade[];
  // Conteúdo do centro do cabeçalho (alternador 3D / Analítico).
  navegacao?: ReactNode;
}) {
  const [aba, setAba] = useState<Aba>('lista');

  // Uma linha por unidade de gestão (HUID). Se o HUID se repetir na view,
  // vale o último — mesma regra dos indicadores do 3D.
  const linhas = useMemo<Linha[]>(() => {
    const porHuid = new Map<string, Unidade>();
    unidades.forEach((u) => {
      if (u.unidadeGestao) porHuid.set(String(u.unidadeGestao), u);
    });

    return Array.from(porHuid.values()).map((u) => ({
      huid: String(u.unidadeGestao ?? '').trim(),
      pai: String(u.unidadeGestaoPai ?? '').trim(),
      armazem: String(u.armazem ?? '').trim(),
      item: String(u.item ?? '').trim(),
      grupo: String(u.grupoItem ?? '').trim().toUpperCase(),
      quantidade: Number(u.quantidade) || 0,
      unidade: String(u.unidade ?? '').trim(),
      local: String(u.localizacao ?? '').trim(),
      prateleira: String(u.prateleira ?? '').trim(),
      nivel: String(u.nivel ?? '').trim(),
      posicao: String(u.posicao ?? '').trim(),
      lote: String(u.lote ?? '').trim(),
      sfst: Number(u.sfst) || 0,
    }));
  }, [unidades]);

  const armazensDisponiveis = useMemo(() => {
    const set = new Set<string>();
    linhas.forEach((l) => l.armazem && set.add(l.armazem));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [linhas]);

  return (
    <main className={`${base.tela} ${estilos.pagina}`}>
      <header className={base.cabecalho}>
        <div className={base.marca}>
          <strong>PROTECTA</strong>
          <span>Proteção a toda Prova</span>
        </div>
        <div>{navegacao}</div>
      </header>

      {/* Título + abas */}
      <div className={estilos.topo}>
        <h1>Analítico</h1>
        <div className={base.segmentos}>
          {([['lista', 'Lista de unidades'], ['estoque', 'Estoque mínimo']] as [Aba, string][]).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setAba(id)} aria-pressed={aba === id}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className={estilos.conteudo}>
        {aba === 'lista' ? (
          <AbaLista linhas={linhas} armazens={armazensDisponiveis} />
        ) : (
          <AbaEstoque linhas={linhas} armazens={armazensDisponiveis} />
        )}
      </div>
    </main>
  );
}

function AbaLista({ linhas, armazens }: { linhas: Linha[]; armazens: string[] }) {
  const [busca, setBusca] = useState('');
  const [armazem, setArmazem] = useState('');
  const [ordenarPor, setOrdenarPor] = useState('item');
  const [ordem, setOrdem] = useState<'asc' | 'desc'>('asc');

  const filtradas = useMemo(() => {
    const termo = normalizar(busca);
    let r = linhas;
    if (armazem) r = r.filter((l) => l.armazem === armazem);
    if (termo) {
      r = r.filter(
        (l) =>
          normalizar(l.huid).includes(termo) ||
          normalizar(l.item).includes(termo) ||
          normalizar(l.grupo).includes(termo) ||
          normalizar(l.local).includes(termo) ||
          normalizar(l.lote).includes(termo),
      );
    }

    const col = COLUNAS.find((c) => c.chave === ordenarPor) ?? COLUNAS[0];
    const fator = ordem === 'asc' ? 1 : -1;
    return [...r].sort((a, b) => {
      const va = col.valor(a);
      const vb = col.valor(b);
      if (col.tipo === 'num') return ((va as number) - (vb as number)) * fator;
      return String(va).localeCompare(String(vb), 'pt-BR') * fator;
    });
  }, [linhas, busca, armazem, ordenarPor, ordem]);

  const visiveis = filtradas.slice(0, LIMITE_LINHAS);
  const itensDistintos = useMemo(() => new Set(filtradas.map((l) => l.item)).size, [filtradas]);

  const alternarOrdenacao = (chave: string) => {
    if (ordenarPor === chave) {
      setOrdem((o) => (o === 'asc' ? 'desc' : 'asc'));
    } else {
      setOrdenarPor(chave);
      setOrdem('asc');
    }
  };

  return (
    <div className={estilos.aba}>
      {/* Barra de filtros */}
      <div className={estilos.filtros}>
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por item, HUID, grupo, local, lote..."
          className={estilos.busca}
          aria-label="Buscar unidades"
        />
        <select
          value={armazem}
          onChange={(e) => setArmazem(e.target.value)}
          className={estilos.seletor}
          aria-label="Filtrar por armazém"
        >
          <option value="">Todos os armazéns</option>
          {armazens.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
        <span className={estilos.contagem}>
          {numeroBR(filtradas.length)} unidades · {numeroBR(itensDistintos)} itens
        </span>
      </div>

      {/* Tabela */}
      <div className={estilos.tabela}>
        <table>
          <thead>
            <tr>
              {COLUNAS.map((c) => (
                <th
                  key={c.chave}
                  onClick={() => alternarOrdenacao(c.chave)}
                  className={`${estilos.ordenavel} ${c.classe ?? ''}`}
                  aria-sort={
                    ordenarPor === c.chave
                      ? ordem === 'asc' ? 'ascending' : 'descending'
                      : undefined
                  }
                >
                  {c.titulo}
                  {ordenarPor === c.chave && (
                    <span className={estilos.seta}>{ordem === 'asc' ? '▲' : '▼'}</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((l, i) => (
              <tr key={`${l.huid}-${i}`}>
                {COLUNAS.map((c) => (
                  <td key={c.chave} className={c.classe}>
                    {c.tipo === 'num' ? numeroBR(c.valor(l) as number) : c.valor(l) || '—'}
                  </td>
                ))}
              </tr>
            ))}
            {!visiveis.length && (
              <tr>
                <td colSpan={COLUNAS.length} className={estilos.vazio}>
                  Nenhuma unidade encontrada com os filtros atuais.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {filtradas.length > LIMITE_LINHAS && (
        <p className={estilos.limite}>
          Mostrando {numeroBR(LIMITE_LINHAS)} de {numeroBR(filtradas.length)} linhas. Refine a busca ou o armazém.
        </p>
      )}
    </div>
  );
}

function AbaEstoque({ linhas, armazens }: { linhas: Linha[]; armazens: string[] }) {
  const [busca, setBusca] = useState('');
  const [armazem, setArmazem] = useState('');
  const [soAbaixo, setSoAbaixo] = useState(false);

  // Agrupa por (armazém, item): CONTA quantas caixas (unidades de gestão)
  // daquele item existem no armazém (= estoque real) e pega o sfst
  // (estoque de segurança). Só entra quem tem sfst > 0.
  const comparacao = useMemo(() => {
    const grupos = new Map<
      string,
      { armazem: string; item: string; total: number; minimo: number }
    >();
  /// a chave aqui tem que mostrar 
    linhas.forEach((l) => {
     const chave = `${l.armazem.toUpperCase()}|${l.item.toUpperCase()}`;
      const g =
        grupos.get(chave) ?? { armazem: l.armazem, item: l.item, total: 0, minimo: 0 };
      g.total += l.quantidade // soma  a quantidade de cada unidade dos itens    
      g.minimo = Math.max(g.minimo, l.sfst); /// aqui pega o maior valor de sfst 
      grupos.set(chave, g);
    });

    return Array.from(grupos.values())
      .filter((g) => g.minimo > 0)
      .map((g) => ({
        ...g,
        saldo: g.total - g.minimo,
        abaixo: g.total < g.minimo,
      }));
  }, [linhas]);

  const filtradas = useMemo(() => {
    const termo = normalizar(busca);
    let r = comparacao;
    if (armazem) r = r.filter((c) => c.armazem === armazem);
    if (soAbaixo) r = r.filter((c) => c.abaixo);
    if (termo) r = r.filter((c) => normalizar(c.item).includes(termo));
    // Abaixo primeiro, depois pior saldo.
    return [...r].sort((a, b) => Number(b.abaixo) - Number(a.abaixo) || a.saldo - b.saldo);
  }, [comparacao, busca, armazem, soAbaixo]);

  const totalAbaixo = useMemo(() => comparacao.filter((c) => c.abaixo).length, [comparacao]);

  if (!comparacao.length) {
    return (
      <div className={estilos.semDados}>
        <p>Sem estoque mínimo</p>
      </div>
    );
  }

  return (
    <div className={estilos.aba}>
      <div className={estilos.filtros}>
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar item..."
          className={estilos.busca}
          aria-label="Buscar item"
        />
        <select
          value={armazem}
          onChange={(e) => setArmazem(e.target.value)}
          className={estilos.seletor}
          aria-label="Filtrar por armazém"
        >
          <option value="">Todos os armazéns</option>
          {armazens.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
        <label className={estilos.opcao}>
          <input type="checkbox" checked={soAbaixo} onChange={(e) => setSoAbaixo(e.target.checked)} />
          Abaixo do Mínimo
        </label>
        <span
          className={`${estilos.selo} ${totalAbaixo ? estilos.ruim : estilos.bom}`}
        >
          {numeroBR(totalAbaixo)} item(ns) abaixo do mínimo
        </span>
      </div>

      <div className={estilos.tabela}>
        <table>
          <thead>
            <tr>
              {['Armazém', 'Item', 'Mínimo (sfst)', 'Atual (quantidade)', 'Saldo', 'Situação'].map((t, i) => (
                <th
                  key={t}
                  className={i >= 2 && i <= 4 ? estilos.num : undefined}
                >
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtradas.map((c, i) => (
              <tr key={`${c.armazem}-${c.item}-${i}`}>
                <td>{c.armazem}</td>
                <td>{c.item}</td>
                <td className={estilos.num}>{numeroBR(c.minimo)}</td>
                <td className={estilos.num}>{numeroBR(c.total)}</td>
                <td className={`${estilos.num} ${c.saldo < 0 ? estilos.negativo : estilos.positivo}`}>
                  {c.saldo > 0 ? '+' : ''}
                  {numeroBR(c.saldo)}
                </td>
                <td>
                  <span className={`${estilos.selo} ${c.abaixo ? estilos.ruim : estilos.bom}`}>
                    {c.abaixo ? 'Abaixo' : 'OK'}
                  </span>
                </td>
              </tr>
            ))}
            {!filtradas.length && (
              <tr>
                <td colSpan={6} className={estilos.vazio}>
                  Nenhum item com os filtros atuais.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}