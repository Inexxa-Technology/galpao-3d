'use client';

import { useMemo, useState } from 'react';
import estilos from './TelaLista.module.css';

// Monitor de documentos fiscais integrados com a SEFAZ. Dados mockados.

type GrupoModelo = 'NF-e' | 'CT-e' | 'NFS-e';
type Situacao = 'Autorizada' | 'Cancelada' | 'Denegada';
type Retorno = 'Entregue' | 'Pendente' | 'Erro';
type Manifestacao =
  | 'Sem manifestação'
  | 'Ciência da operação'
  | 'Confirmada'
  | 'Desconhecida'
  | 'Não realizada';

interface Documento {
  nsu: string;
  chave: string;
  cnpjDestinatario: string;
  grupo: string;
  numero: string;
  serie: string;
  emissao: Date;
  grupoModelo: GrupoModelo;
  situacao: Situacao;
  retorno: Retorno;
  manifestacao: Manifestacao;
  criadoEm: Date;
}

const MODELO: Record<GrupoModelo, string> = { 'NF-e': '55', 'CT-e': '57', 'NFS-e': '99' };
const SELO_SITUACAO: Record<Situacao, string> = {
  Autorizada: estilos.ok,
  Cancelada: estilos.critico,
  Denegada: estilos.critico,
};
const SELO_RETORNO: Record<Retorno, string> = {
  Entregue: estilos.ok,
  Pendente: estilos.atencao,
  Erro: estilos.critico,
};

const p = (n: number, t: number) => String(n).padStart(t, '0');
// Chave de 44 dígitos: UF(2) AAMM(4) CNPJ emitente(14) modelo(2) série(3) nº(9) tpEmis(1) cNF(8) DV(1)
const chaveMock = (cnpjEmit: string, modelo: string, serie: number, numero: number, seq: number) =>
  `3526 12${cnpjEmit}${modelo}${p(serie, 3)}${p(numero, 9)}1${p(seq, 8)}0`.replace(' ', '');

const EMITENTES = ['12345678000190', '23456789000101', '34567890000112', '45678901000123'];
const DESTINATARIOS = ['11222333000181', '11222333000262'];
const GRUPOS = ['Compra de insumo', 'Transporte', 'Devolução', 'Serviço'];
const SITUACOES: Situacao[] = ['Autorizada', 'Autorizada', 'Autorizada', 'Cancelada', 'Denegada'];
const RETORNOS: Retorno[] = ['Entregue', 'Entregue', 'Pendente', 'Erro'];
const MANIFS: Manifestacao[] = ['Sem manifestação', 'Ciência da operação', 'Confirmada', 'Confirmada', 'Desconhecida', 'Não realizada'];
const MODELOS: GrupoModelo[] = ['NF-e', 'NF-e', 'NF-e', 'CT-e', 'NFS-e'];

const BASE = Date.now();
function gerar(qtd: number, inicio: number): Documento[] {
  return Array.from({ length: qtd }, (_, k) => {
    const i = inicio + k;
    const modelo = MODELOS[i % MODELOS.length];
    const serie = (i % 3) + 1;
    const numero = 104000 + i * 13;
    return {
      nsu: p(9000 + i, 15),
      chave: chaveMock(EMITENTES[i % EMITENTES.length], MODELO[modelo], serie, numero, 1000 + i),
      cnpjDestinatario: DESTINATARIOS[i % DESTINATARIOS.length],
      grupo: GRUPOS[i % GRUPOS.length],
      numero: String(numero),
      serie: String(serie),
      emissao: new Date(BASE - i * 5 * 3_600_000),
      grupoModelo: modelo,
      situacao: SITUACOES[i % SITUACOES.length],
      retorno: RETORNOS[i % RETORNOS.length],
      manifestacao: MANIFS[i % MANIFS.length],
      criadoEm: new Date(BASE - i * 5 * 3_600_000 + 20 * 60_000),
    };
  }).reverse();
}

const blocos = (c: string) => c.replace(/(.{4})(?=.)/g, '$1 ');
const cnpjFmt = (c: string) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
const data = (d: Date) => d.toLocaleDateString('pt-BR');
const dataHora = (d: Date) => d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

// ---------- downloads mockados ----------

function baixar(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// PDF mínimo (uma página de texto). Placeholder do DANFE até haver backend.
function pdfMock(linhas: string[]): Blob {
  const esc = (s: string) => semAcento(s).replace(/[\\()]/g, '\\$&');
  const fluxo = `BT /F1 12 Tf 50 780 Td 18 TL ${linhas.map((l) => `(${esc(l)}) '`).join(' ')} ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R /Resources << /Font << /F1 4 0 R >> >> >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${fluxo.length} >>\nstream\n${fluxo}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const pos = objs.map((o, i) => {
    const at = pdf.length;
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  pos.forEach((at) => (pdf += `${p(at, 10)} 00000 n \n`));
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([pdf], { type: 'application/pdf' });
}

function baixarPdf(d: Documento) {
  baixar(
    pdfMock([
      `DANFE (exemplo mock) - ${d.grupoModelo}`,
      `Chave: ${blocos(d.chave)}`,
      `Numero/Serie: ${d.numero} / ${d.serie}`,
      `Emissao: ${data(d.emissao)}`,
      `CNPJ destinatario: ${cnpjFmt(d.cnpjDestinatario)}`,
      `Situacao: ${d.situacao}`,
    ]),
    `${d.chave}.pdf`
  );
}

function baixarXml(d: Documento) {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Documento de exemplo (mock): não é um XML real da SEFAZ. -->
<nfeProc>
  <NFe><infNFe Id="NFe${d.chave}">
    <ide><nNF>${d.numero}</nNF><serie>${d.serie}</serie><dhEmi>${d.emissao.toISOString()}</dhEmi></ide>
    <dest><CNPJ>${d.cnpjDestinatario}</CNPJ></dest>
  </infNFe></NFe>
  <protNFe><infProt><chNFe>${d.chave}</chNFe><nProt>${d.nsu}</nProt></infProt></protNFe>
</nfeProc>
`;
  baixar(new Blob([xml], { type: 'application/xml' }), `${d.chave}.xml`);
}

// ---------- tela ----------

export default function MonitorDocumentoFiscalProduto() {
  const [docs, setDocs] = useState<Documento[]>(() => gerar(16, 0));
  const [atualizadoEm, setAtualizadoEm] = useState(() => new Date());
  const [carregando, setCarregando] = useState(false);

  const [grupoModelo, setGrupoModelo] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [chave, setChave] = useState('');
  const [situacao, setSituacao] = useState('');
  const [retorno, setRetorno] = useState('');

  // Sem backend: o refresh simula a chegada de novos documentos da SEFAZ.
  function atualizar() {
    setCarregando(true);
    setTimeout(() => {
      setDocs((l) => [...gerar(2, l.length), ...l]);
      setAtualizadoEm(new Date());
      setCarregando(false);
    }, 700);
  }

  const visiveis = useMemo(() => {
    const cnpjDig = cnpj.replace(/\D/g, '');
    const chaveDig = chave.replace(/\s/g, '');
    return docs.filter(
      (d) =>
        (!grupoModelo || d.grupoModelo === grupoModelo) &&
        (!cnpjDig || d.cnpjDestinatario.includes(cnpjDig)) &&
        (!chaveDig || d.chave.includes(chaveDig)) &&
        (!situacao || d.situacao === situacao) &&
        (!retorno || d.retorno === retorno)
    );
  }, [docs, grupoModelo, cnpj, chave, situacao, retorno]);

  const temFiltro = Boolean(grupoModelo || cnpj || chave || situacao || retorno);

  return (
    <div className={estilos.tela}>
      <header className={estilos.cabecalho}>
        <div>
          <h1>Monitor documento fiscal</h1>
          <p>
            {visiveis.length} de {docs.length} documentos · atualizado às{' '}
            {atualizadoEm.toLocaleTimeString('pt-BR')} · dados mockados
          </p>
        </div>
        <button type="button" className={estilos.primario} onClick={atualizar} disabled={carregando}>
          <span className={carregando ? estilos.girando : undefined}>⟳</span>{' '}
          {carregando ? 'Atualizando…' : 'Atualizar'}
        </button>
      </header>

      <div className={estilos.filtros}>
        <select value={grupoModelo} onChange={(e) => setGrupoModelo(e.target.value)} aria-label="Grupo modelo">
          <option value="">Todos os grupos modelo</option>
          <option>NF-e</option>
          <option>CT-e</option>
          <option>NFS-e</option>
        </select>
        <input
          className={estilos.curto}
          placeholder="CNPJ destinatário"
          inputMode="numeric"
          value={cnpj}
          onChange={(e) => setCnpj(e.target.value)}
        />
        <input
          placeholder="Chave de acesso"
          inputMode="numeric"
          value={chave}
          onChange={(e) => setChave(e.target.value)}
        />
        <select value={situacao} onChange={(e) => setSituacao(e.target.value)} aria-label="Situação do documento">
          <option value="">Todas as situações</option>
          <option>Autorizada</option>
          <option>Cancelada</option>
          <option>Denegada</option>
        </select>
        <select value={retorno} onChange={(e) => setRetorno(e.target.value)} aria-label="Status retorno">
          <option value="">Todos os retornos</option>
          <option>Entregue</option>
          <option>Pendente</option>
          <option>Erro</option>
        </select>
        {temFiltro && (
          <button
            type="button"
            className={estilos.sec}
            onClick={() => { setGrupoModelo(''); setCnpj(''); setChave(''); setSituacao(''); setRetorno(''); }}
          >
            Limpar
          </button>
        )}
      </div>

      <div className={estilos.cartao}>
        <table className={estilos.tabela}>
          <thead>
            <tr>
              <th>NSU</th><th>Chave de acesso</th><th>CNPJ destinatário</th><th>Grupo</th>
              <th>Nº NF</th><th>Série</th><th>Emissão</th><th>Grupo modelo</th>
              <th>Situação do documento</th><th>Retorno</th><th>Manifestação</th>
              <th>Criado em</th><th />
            </tr>
          </thead>
          <tbody>
            {visiveis.map((d) => (
              <tr key={d.nsu}>
                <td className={estilos.chaveCell}>{d.nsu}</td>
                <td className={estilos.chaveCell} title={blocos(d.chave)}>{d.chave}</td>
                <td className={estilos.chaveCell}>{cnpjFmt(d.cnpjDestinatario)}</td>
                <td>{d.grupo}</td>
                <td className={estilos.mono}>{d.numero}</td>
                <td className={estilos.mono}>{d.serie}</td>
                <td className={estilos.nowrap}>{data(d.emissao)}</td>
                <td>{d.grupoModelo}</td>
                <td><span className={`${estilos.selo} ${SELO_SITUACAO[d.situacao]}`}>{d.situacao}</span></td>
                <td><span className={`${estilos.selo} ${SELO_RETORNO[d.retorno]}`}>{d.retorno}</span></td>
                <td className={estilos.nowrap}>{d.manifestacao}</td>
                <td className={estilos.nowrap}>{dataHora(d.criadoEm)}</td>
                <td className={estilos.acoes}>
                  <button type="button" onClick={() => baixarPdf(d)} title="Baixar PDF (DANFE)">PDF</button>
                  <button type="button" onClick={() => baixarXml(d)} title="Baixar XML">XML</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visiveis.length && <p className={estilos.vazio}>Nenhum documento encontrado.</p>}
      </div>
    </div>
  );
}
