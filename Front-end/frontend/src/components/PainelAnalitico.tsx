'use client';

import { useMemo, useState } from 'react';
import type { Unidade } from '../services/unidadesService';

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
  { chave: 'quantidade', titulo: 'Qtd', tipo: 'num', valor: (l) => l.quantidade, classe: 'text-right tabular-nums' },
  { chave: 'unidade', titulo: 'Un.', tipo: 'texto', valor: (l) => l.unidade },
  { chave: 'local', titulo: 'Local', tipo: 'texto', valor: (l) => l.local },
  { chave: 'endereco', titulo: 'Endereço', tipo: 'texto', valor: (l) => enderecoTexto(l) },
  { chave: 'lote', titulo: 'Lote', tipo: 'texto', valor: (l) => l.lote },
  { chave: 'pai', titulo: 'Und. Pai', tipo: 'texto', valor: (l) => l.pai },
];

export default function PainelAnalitico({ unidades }: { unidades: Unidade[] }) {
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
    }));
  }, [unidades]);

  const armazensDisponiveis = useMemo(() => {
    const set = new Set<string>();
    linhas.forEach((l) => l.armazem && set.add(l.armazem));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [linhas]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0a0f1a] text-white">
      {/* Cabeçalho */}
      <header className="flex flex-wrap items-center gap-3 border-b border-[#26344d] bg-[#0c1424]/95 px-4 py-2.5">
        <div>
          <p className="text-xs font-bold tracking-[0.16em] text-slate-100">GALPÃO 3D · ANALÍTICO</p>
          <p className="text-[10px] text-slate-400">Lista de unidades de gestão · Infor LN / SQL Server</p>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-hidden px-3 pb-20 pt-3">
        <AbaLista linhas={linhas} armazens={armazensDisponiveis} />
      </div>
    </div>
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
    <div className="flex h-full flex-col gap-3">
      {/* Barra de filtros */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por item, HUID, grupo, local, lote..."
          className="min-w-[240px] flex-1 rounded-lg border border-[#31415c] bg-[#141f33] px-3 py-2 text-xs text-white outline-none placeholder:text-slate-500"
        />
        <select
          value={armazem}
          onChange={(e) => setArmazem(e.target.value)}
          className="rounded-lg border border-[#31415c] bg-[#141f33] px-3 py-2 text-xs text-white outline-none"
        >
          <option value="">Todos os armazéns</option>
          {armazens.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
        <span className="text-[11px] text-slate-400">
          {numeroBR(filtradas.length)} unidades · {numeroBR(itensDistintos)} itens
        </span>
      </div>

      {/* Tabela */}
      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-[#263650]">
        <table className="w-full border-collapse text-[11px]">
          <thead className="sticky top-0 z-10 bg-[#111c2e]">
            <tr>
              {COLUNAS.map((c) => (
                <th
                  key={c.chave}
                  onClick={() => alternarOrdenacao(c.chave)}
                  className="cursor-pointer select-none whitespace-nowrap border-b border-[#263650] px-3 py-2 text-left font-bold tracking-wide text-slate-400 hover:text-white"
                >
                  {c.titulo}
                  {ordenarPor === c.chave && (
                    <span className="ml-1 text-blue-300">{ordem === 'asc' ? '▲' : '▼'}</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((l, i) => (
              <tr key={`${l.huid}-${i}`} className="border-b border-[#1a2740] hover:bg-white/5">
                {COLUNAS.map((c) => (
                  <td key={c.chave} className={`whitespace-nowrap px-3 py-1.5 text-slate-200 ${c.classe ?? ''}`}>
                    {c.tipo === 'num' ? numeroBR(c.valor(l) as number) : c.valor(l) || '—'}
                  </td>
                ))}
              </tr>
            ))}
            {!visiveis.length && (
              <tr>
                <td colSpan={COLUNAS.length} className="px-3 py-8 text-center text-slate-500">
                  Nenhuma unidade encontrada com os filtros atuais.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="h-10" />
      </div>

      {filtradas.length > LIMITE_LINHAS && (
        <p className="text-center text-[10px] text-slate-500">
          Mostrando {numeroBR(LIMITE_LINHAS)} de {numeroBR(filtradas.length)} linhas. Refine a busca ou o armazém.
        </p>
      )}
    </div>
  );
}
