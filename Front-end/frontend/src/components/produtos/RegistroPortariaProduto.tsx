'use client';

import { useEffect, useRef, useState } from 'react';
import estilos from './TelaLista.module.css';

// Adaptação das views Portaria/Index, _Lista, Registrar e _NotasSistema do
// portaria-nfe (C#). Dados mockados: a validação real das chaves (existência
// no LN, liberação do Fiscal, duplicidade) virá do backend.

type StatusNota = 'EmVerificacao' | 'Aprovada' | 'Rejeitada';
type StatusRegistro = 'NaPortaria' | 'Aprovado';

interface Nota { chave: string; numero: string; status: StatusNota }
interface Registro {
  id: number;
  placa: string;
  motorista: string;
  notas: Nota[];
  entrada: Date;
  status: StatusRegistro;
  aprovadoEm?: Date;
  aprovadoPor?: string;
}
interface NotaSistema { chave: string; numero: string; fornecedor: string; cnpj: string; saida: Date }

// Chave de acesso de 44 dígitos: UF(2) AAMM(4) CNPJ(14) mod(2) série(3) nº(9) ...
function chaveMock(cnpj: string, serie: number, numero: number, seq: number) {
  const p = (n: number, t: number) => String(n).padStart(t, '0');
  return `3526${'12'}${cnpj}55${p(serie, 3)}${p(numero, 9)}1${p(seq, 8)}0`;
}
const dec = (chave: string) =>
  /^\d{44}$/.test(chave)
    ? { cnpj: chave.slice(6, 20), numero: Number(chave.slice(25, 34)), serie: Number(chave.slice(22, 25)) }
    : null;

const blocos = (c: string) => c.replace(/(.{4})(?=.)/g, '$1 ');
const cnpjFmt = (c: string) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
const dataHora = (d: Date) =>
  d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const hora = (d: Date) => d.toLocaleTimeString('pt-BR');

const FORNECEDORES = [
  ['Aços Brasil S.A.', '12345678000190'],
  ['Plásticos Alfa Ltda', '23456789000101'],
  ['Embalagens Norte ME', '34567890000112'],
  ['Metalúrgica Minas', '45678901000123'],
];
const NOTAS_SISTEMA: NotaSistema[] = Array.from({ length: 12 }, (_, i) => {
  const [fornecedor, cnpj] = FORNECEDORES[i % FORNECEDORES.length];
  return {
    chave: chaveMock(cnpj, 1, 104500 + i * 7, 1000 + i),
    numero: String(104500 + i * 7),
    fornecedor,
    cnpj,
    saida: new Date(Date.now() - i * 3_600_000),
  };
});
const POR_PAGINA = 5;

const agora = Date.now();
const MOCK: Registro[] = [
  {
    id: 1, placa: 'ABC1D23', motorista: 'João Ferreira', status: 'Aprovado',
    entrada: new Date(agora - 3 * 3_600_000), aprovadoEm: new Date(agora - 3_600_000), aprovadoPor: 'Fiscal Marina',
    notas: [{ chave: chaveMock('12345678000190', 1, 104522, 1), numero: '104522', status: 'Aprovada' }],
  },
  {
    id: 2, placa: 'QWE4R56', motorista: 'Marcos Silva', status: 'Aprovado',
    entrada: new Date(agora - 2 * 3_600_000), aprovadoEm: new Date(agora - 1_800_000), aprovadoPor: 'Fiscal Marina',
    notas: [
      { chave: chaveMock('23456789000101', 2, 88310, 2), numero: '88310', status: 'Aprovada' },
      { chave: chaveMock('45678901000123', 1, 5521, 3), numero: '5521', status: 'Rejeitada' },
    ],
  },
  {
    id: 3, placa: 'JKL7M89', motorista: 'Eduardo Costa', status: 'NaPortaria',
    entrada: new Date(agora - 40 * 60_000),
    notas: [{ chave: chaveMock('34567890000112', 1, 20987, 4), numero: '20987', status: 'EmVerificacao' }],
  },
];

export default function RegistroPortariaProduto() {
  const [registros, setRegistros] = useState<Registro[]>(MOCK);
  const [novo, setNovo] = useState(false);
  const [atualizado, setAtualizado] = useState(() => new Date());

  // A lista original recarrega sozinha; aqui só atualiza o carimbo de hora.
  useEffect(() => {
    const t = setInterval(() => setAtualizado(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  function liberar(r: Registro) {
    const devolver = r.notas.filter((n) => n.status === 'Rejeitada').map((n) => n.numero || n.chave.slice(-8));
    const aviso = devolver.length
      ? `\n\nATENÇÃO: devolver ao fornecedor a(s) nota(s) nº ${devolver.join(', ')}.`
      : '';
    // Saiu: some da lista de abertos.
    if (window.confirm(`Confirmar a saída do caminhão ${r.placa}?${aviso}`))
      setRegistros((l) => l.filter((x) => x.id !== r.id));
  }

  function remover(r: Registro) {
    if (
      window.confirm(
        `Remover o registro do caminhão ${r.placa}? Use só se foi criado errado; depois é possível registrar de novo.`
      )
    )
      setRegistros((l) => l.filter((x) => x.id !== r.id));
  }

  if (novo)
    return (
      <NovoRegistro
        placasEmUso={registros.map((r) => r.placa)}
        onCancelar={() => setNovo(false)}
        onRegistrar={(dados) => {
          setRegistros((l) => [
            ...l,
            {
              ...dados,
              id: Math.max(0, ...l.map((x) => x.id)) + 1,
              entrada: new Date(),
              status: 'NaPortaria',
              // Mock: toda nota nova entra em verificação no Fiscal.
              notas: dados.chaves.map((chave) => ({
                chave,
                numero: String(dec(chave)?.numero ?? ''),
                status: 'EmVerificacao',
              })),
            },
          ]);
          setNovo(false);
        }}
      />
    );

  return (
    <div className={estilos.tela}>
      <header className={estilos.cabecalho}>
        <div>
          <h1>Registros de Portaria</h1>
          <p>dados mockados</p>
        </div>
        <button type="button" className={estilos.primario} onClick={() => setNovo(true)}>
          Novo Registro
        </button>
      </header>

      {!registros.length ? (
        <p className={estilos.vazio}>Nenhum registro de portaria em aberto.</p>
      ) : (
        <div className={estilos.cartao}>
          <table className={estilos.tabela}>
            <thead>
              <tr>
                <th>Placa</th><th>Motorista</th><th>Notas</th><th>Registrado em</th>
                <th>Aprovação</th><th style={{ textAlign: 'right' }}>Situação</th>
              </tr>
            </thead>
            <tbody>
              {registros.map((r) => {
                const aprovado = r.status === 'Aprovado';
                const devolver = r.notas.filter((n) => n.status === 'Rejeitada').map((n) => n.numero || n.chave.slice(-8));
                return (
                  <tr key={r.id} className={aprovado ? estilos.linhaOk : ''}>
                    <td className={estilos.placa}>{r.placa}</td>
                    <td>{r.motorista}</td>
                    <td>
                      {r.notas.map((n) => {
                        const rotulo = n.numero || 's/ nº';
                        return n.status === 'Rejeitada' ? (
                          <span key={n.chave} className={`${estilos.selo} ${estilos.critico} ${estilos.nota}`} title="Nota recusada: o material volta ao fornecedor">
                            {rotulo} · devolver
                          </span>
                        ) : n.status === 'Aprovada' ? (
                          <span key={n.chave} className={`${estilos.selo} ${estilos.ok} ${estilos.nota}`} title="Nota liberada pelo Fiscal">
                            {rotulo}
                          </span>
                        ) : (
                          <span key={n.chave} className={`${estilos.selo} ${estilos.atencao} ${estilos.nota}`} title="Nota ainda aberta no Fiscal">
                            {rotulo} · em verificação
                          </span>
                        );
                      })}
                    </td>
                    <td className={estilos.mono}>{dataHora(r.entrada)}</td>
                    <td>{aprovado && r.aprovadoEm && `às ${r.aprovadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} por ${r.aprovadoPor}`}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {aprovado ? (
                        <>
                          <span className={`${estilos.selo} ${estilos.ok}`}>PODE SAIR</span>{' '}
                          <button type="button" className={estilos.sucesso} onClick={() => liberar(r)}>Liberar saída</button>{' '}
                          <button type="button" className={estilos.perigo} onClick={() => remover(r)}>Remover</button>
                          {devolver.length > 0 && (
                            <div className={estilos.aviso}>Devolver a(s) nota(s) nº {devolver.join(', ')}</div>
                          )}
                        </>
                      ) : (
                        <>
                          <span className={`${estilos.selo} ${estilos.atencao}`}>Na Portaria</span>{' '}
                          <button type="button" className={estilos.perigo} onClick={() => remover(r)}>Remover</button>
                          {/* Mock: simula a aprovação pelo Fiscal. */}
                          {' '}
                          <button
                            type="button"
                            className={estilos.sec}
                            title="Simulação: em produção quem aprova é o Fiscal, no LN"
                            onClick={() =>
                              setRegistros((l) =>
                                l.map((x) =>
                                  x.id === r.id
                                    ? {
                                        ...x,
                                        status: 'Aprovado',
                                        aprovadoEm: new Date(),
                                        aprovadoPor: 'Fiscal (simulado)',
                                        notas: x.notas.map((n) => ({ ...n, status: 'Aprovada' })),
                                      }
                                    : x
                                )
                              )
                            }
                          >
                            Simular aprovação
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className={estilos.ajuda} style={{ marginTop: 12 }}>
        Atualizado às {hora(atualizado)}. Registros aprovados ficam na lista até a saída ser liberada.
      </p>
    </div>
  );
}

// ---------- Novo registro (Registrar.cshtml + leitura-nfe.js) ----------

function NovoRegistro({
  placasEmUso,
  onCancelar,
  onRegistrar,
}: {
  placasEmUso: string[];
  onCancelar: () => void;
  onRegistrar: (d: { placa: string; motorista: string; chaves: string[] }) => void;
}) {
  const [motorista, setMotorista] = useState('');
  const [placa, setPlaca] = useState('');
  const [leitura, setLeitura] = useState('');
  const [chaves, setChaves] = useState<string[]>([]);
  const [erros, setErros] = useState<string[]>([]);
  const [painel, setPainel] = useState(false);
  const [pagina, setPagina] = useState(1);

  const refPlaca = useRef<HTMLInputElement>(null);
  const refLeitura = useRef<HTMLInputElement>(null);

  // O leitor USB digita a chave e envia Enter.
  function adicionarDigitada() {
    const chave = leitura.trim();
    setLeitura('');
    if (chave) setChaves((l) => [...l, chave]);
  }

  // Enter nos campos de texto avança em vez de enviar o formulário.
  const avancar = (prox: React.RefObject<HTMLInputElement | null>) => (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    prox.current?.focus();
  };

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const lista: string[] = [];
    if (!motorista.trim()) lista.push('Informe o nome do motorista.');
    if (!placa.trim()) lista.push('Informe a placa.');
    else if (placasEmUso.includes(placa.trim().toUpperCase()))
      lista.push(`Já existe um registro em aberto para a placa ${placa.trim().toUpperCase()}.`);
    if (!chaves.length) lista.push('Adicione ao menos uma NF-e.');
    // Mock da conferência que o LN fará: chaves repetidas.
    if (new Set(chaves).size !== chaves.length) lista.push('Há chaves de acesso repetidas.');
    setErros(lista);
    if (lista.length) return;
    onRegistrar({ placa: placa.trim().toUpperCase(), motorista: motorista.trim(), chaves });
  }

  const paginaItens = NOTAS_SISTEMA.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const temProxima = pagina * POR_PAGINA < NOTAS_SISTEMA.length;

  return (
    <div className={estilos.tela}>
      <header className={estilos.cabecalho}>
        <h1>Novo Registro de Portaria</h1>
      </header>

      <form onSubmit={enviar}>
        {erros.length > 0 && (
          <div className={`${estilos.banner} ${estilos.bannerErro}`} role="alert">
            {erros.map((m) => <div key={m}>{m}</div>)}
          </div>
        )}

        <div className={estilos.cartao} style={{ padding: 16, display: 'grid', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              Nome do Motorista
              <input
                className={estilos.campo}
                value={motorista}
                maxLength={60}
                autoComplete="off"
                autoFocus
                onChange={(e) => setMotorista(e.target.value)}
                onKeyDown={avancar(refPlaca)}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              Placa
              <input
                ref={refPlaca}
                className={`${estilos.campo} ${estilos.placa}`}
                value={placa}
                maxLength={8}
                placeholder="ABC1D23"
                autoComplete="off"
                onChange={(e) => setPlaca(e.target.value.toUpperCase())}
                onKeyDown={avancar(refLeitura)}
              />
            </label>
          </div>

          <div>
            <strong>Leitura da NF-e</strong>
            <div className={estilos.leitura} style={{ marginTop: 6 }}>
              <input
                ref={refLeitura}
                className={estilos.campo}
                value={leitura}
                autoComplete="off"
                placeholder="Passe o leitor no código de barras do DANFE (ou digite a chave e tecle Enter)"
                onChange={(e) => setLeitura(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  adicionarDigitada();
                }}
              />
              <button
                type="button"
                className={estilos.primario}
                onClick={() => { adicionarDigitada(); refLeitura.current?.focus(); }}
              >
                Adicionar
              </button>
            </div>
            <button
              type="button"
              className={estilos.sec}
              style={{ marginTop: 8 }}
              onClick={() => { setPainel((p) => !p); setPagina(1); }}
            >
              {painel ? 'Fechar a lista de notas do sistema' : 'Escolher entre as notas do sistema'}
            </button>
          </div>

          {painel && (
            <div className={estilos.painel}>
              <table className={estilos.tabela}>
                <thead>
                  <tr><th>Nº</th><th>Fornecedor</th><th>CNPJ</th><th>Saída</th><th /></tr>
                </thead>
                <tbody>
                  {paginaItens.map((n) => {
                    const ja = chaves.includes(n.chave);
                    return (
                      <tr key={n.chave}>
                        <td><strong>{n.numero}</strong></td>
                        <td>{n.fornecedor}</td>
                        <td className={estilos.mono}>{cnpjFmt(n.cnpj)}</td>
                        <td className={estilos.mono}>{dataHora(n.saida)}</td>
                        <td className={estilos.acoes}>
                          <button type="button" disabled={ja} onClick={() => setChaves((l) => [...l, n.chave])}>
                            {ja ? 'Adicionada' : 'Adicionar'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className={estilos.paginacao}>
                <button type="button" className={estilos.sec} disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>« Anterior</button>
                <span className={estilos.ajuda}>Página {pagina}</span>
                <button type="button" className={estilos.sec} disabled={!temProxima} onClick={() => setPagina(pagina + 1)}>Próxima »</button>
              </div>
            </div>
          )}

          <table className={estilos.tabela}>
            <thead>
              <tr><th>#</th><th>Chave de Acesso</th><th>Emitente</th><th>Nº / Série</th><th /></tr>
            </thead>
            <tbody>
              {chaves.map((chave, i) => {
                const d = dec(chave);
                return (
                  <tr key={`${chave}-${i}`}>
                    <td>{i + 1}</td>
                    <td className={estilos.chave}>{blocos(chave)}</td>
                    <td className={estilos.mono}>{d ? cnpjFmt(d.cnpj) : ''}</td>
                    <td className={estilos.mono}>{d ? `${d.numero} / ${d.serie}` : ''}</td>
                    <td className={estilos.acoes}>
                      <button type="button" onClick={() => { setChaves((l) => l.filter((_, j) => j !== i)); refLeitura.current?.focus(); }}>
                        Remover
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className={estilos.rodape} style={{ justifyContent: 'flex-start', marginTop: 14 }}>
          <button type="submit" className={estilos.primario}>
            {chaves.length ? `Registrar (${chaves.length} NF-e)` : 'Registrar'}
          </button>
          <button type="button" onClick={onCancelar}>Cancelar</button>
        </div>
      </form>
    </div>
  );
}
