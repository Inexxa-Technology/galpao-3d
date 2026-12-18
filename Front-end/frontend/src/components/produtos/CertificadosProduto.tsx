'use client';

import { useState } from 'react';
import { useClientes } from '../clientes/ClientesContext';
import { formatarCnpj, soDigitos } from '../clientes/tipos';
import { useUsuarios } from '../usuarios/UsuariosContext';
import estilos from './TelaLista.module.css';

// Cadastro de certificado digital (A1) por CNPJ. Dados mockados.
// O arquivo (.pfx/.p12) e a senha NÃO são guardados nesta versão; no backend
// o arquivo vai criptografado e a validade será lida do próprio certificado.

interface Certificado {
  id: number;
  tenantId: number;
  cnpj: string;
  descricao: string;
  arquivo: string;
  validade: string; // AAAA-MM-DD
  ativo: boolean;
}

const dia = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const MOCK: Certificado[] = [
  { id: 1, tenantId: 1, cnpj: '11222333000181', descricao: 'Protecta Indústria - matriz', arquivo: 'protecta-matriz.pfx', validade: dia(210), ativo: true },
  { id: 2, tenantId: 1, cnpj: '11222333000262', descricao: 'Protecta Indústria - filial', arquivo: 'protecta-filial.pfx', validade: dia(18), ativo: true },
  { id: 3, tenantId: 2, cnpj: '98765432000155', descricao: 'Metalúrgica Minas', arquivo: 'minas.p12', validade: dia(-12), ativo: true },
];

function situacao(c: Certificado): { rotulo: string; classe: string } {
  if (!c.ativo) return { rotulo: 'Inativo', classe: estilos.neutro };
  const dias = Math.ceil((new Date(c.validade + 'T23:59:59').getTime() - Date.now()) / 86_400_000);
  if (dias < 0) return { rotulo: 'Vencido', classe: estilos.critico };
  if (dias <= 30) return { rotulo: `Vence em ${dias} dia(s)`, classe: estilos.atencao };
  return { rotulo: 'Válido', classe: estilos.ok };
}

type Rascunho = Omit<Certificado, 'id' | 'arquivo'> & { id?: number; arquivo: string };

export default function CertificadosProduto() {
  const { atual } = useUsuarios();
  const { clientes } = useClientes();
  const souSuper = atual.perfil === 'superadmin';

  const [todos, setTodos] = useState<Certificado[]>(MOCK);
  const [form, setForm] = useState<Rascunho | null>(null);
  const [aviso, setAviso] = useState('');

  // Admin do cliente só enxerga e cadastra os certificados do próprio cliente.
  const lista = todos.filter((c) => souSuper || c.tenantId === atual.tenantId);
  const nomeCliente = (id: number) => clientes.find((c) => c.id === id)?.nome ?? '—';

  const novo = (): Rascunho => ({
    tenantId: souSuper ? clientes[0]?.id ?? 0 : atual.tenantId ?? 0,
    cnpj: '', descricao: '', arquivo: '', validade: '', ativo: true,
  });

  return (
    <div className={estilos.tela}>
      <header className={estilos.cabecalho}>
        <div>
          <h1>Certificados digitais</h1>
          <p>Certificado A1 por CNPJ, usado na consulta à SEFAZ · dados mockados</p>
        </div>
        <button type="button" className={estilos.primario} onClick={() => setForm(novo())}>
          Novo certificado
        </button>
      </header>

      {aviso && <div className={estilos.banner}>{aviso}</div>}

      <div className={estilos.cartao}>
        <table className={estilos.tabela}>
          <thead>
            <tr>
              <th>CNPJ</th><th>Descrição</th>{souSuper && <th>Cliente</th>}
              <th>Arquivo</th><th>Validade</th><th>Situação</th><th />
            </tr>
          </thead>
          <tbody>
            {lista.map((c) => {
              const s = situacao(c);
              return (
                <tr key={c.id}>
                  <td className={estilos.mono}>{formatarCnpj(c.cnpj)}</td>
                  <td>{c.descricao}</td>
                  {souSuper && <td>{nomeCliente(c.tenantId)}</td>}
                  <td>{c.arquivo}</td>
                  <td className={estilos.mono}>{new Date(c.validade + 'T00:00').toLocaleDateString('pt-BR')}</td>
                  <td><span className={`${estilos.selo} ${s.classe}`}>{s.rotulo}</span></td>
                  <td className={estilos.acoes}>
                    <button type="button" onClick={() => setForm(c)}>Editar</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!lista.length && <p className={estilos.vazio}>Nenhum certificado cadastrado.</p>}
      </div>

      {form && (
        <FormCertificado
          inicial={form}
          todos={todos}
          clientes={clientes}
          podeEscolherCliente={souSuper}
          onCancelar={() => setForm(null)}
          onSalvar={(d) => {
            setTodos((l) =>
              d.id !== undefined
                ? l.map((c) => (c.id === d.id ? { ...c, ...d, id: c.id } : c))
                : [...l, { ...d, id: Math.max(0, ...l.map((c) => c.id)) + 1 }]
            );
            setForm(null);
            setAviso(d.id !== undefined ? 'Certificado atualizado.' : 'Certificado cadastrado.');
          }}
        />
      )}
    </div>
  );
}

function FormCertificado({
  inicial,
  todos,
  clientes,
  podeEscolherCliente,
  onCancelar,
  onSalvar,
}: {
  inicial: Rascunho;
  todos: Certificado[];
  clientes: { id: number; nome: string }[];
  podeEscolherCliente: boolean;
  onCancelar: () => void;
  onSalvar: (d: Certificado | (Omit<Certificado, 'id'> & { id?: number })) => void;
}) {
  const existente = inicial.id !== undefined;
  const [f, setF] = useState(inicial);
  const [cnpj, setCnpj] = useState(inicial.cnpj ? formatarCnpj(inicial.cnpj) : '');
  const [senha, setSenha] = useState('');
  const [novoArquivo, setNovoArquivo] = useState<string | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const dig = soDigitos(cnpj);
    const er: Record<string, string> = {};
    if (dig.length !== 14) er.cnpj = 'O CNPJ deve ter 14 dígitos.';
    else if (todos.some((c) => c.cnpj === dig && c.id !== f.id))
      er.cnpj = 'Já existe um certificado para este CNPJ. Edite-o para trocar o arquivo.';
    if (!f.descricao.trim()) er.descricao = 'Informe a descrição.';
    if (!existente && !novoArquivo) er.arquivo = 'Envie o arquivo do certificado (.pfx ou .p12).';
    if (novoArquivo && !senha) er.senha = 'Informe a senha do certificado.';
    if (!f.validade) er.validade = 'Informe a validade.';
    setErros(er);
    if (Object.keys(er).length) return;
    onSalvar({
      ...f,
      cnpj: dig,
      descricao: f.descricao.trim(),
      arquivo: novoArquivo ?? f.arquivo,
    });
  }

  const erro = (k: string) => erros[k] && <span className={estilos.erro}>{erros[k]}</span>;

  return (
    <div className={estilos.fundo} onClick={onCancelar}>
      <form className={estilos.modal} onClick={(e) => e.stopPropagation()} onSubmit={enviar}>
        <h2>{existente ? 'Editar certificado' : 'Novo certificado'}</h2>

        <label>
          Cliente
          <select
            value={f.tenantId}
            disabled={!podeEscolherCliente || existente}
            onChange={(e) => setF({ ...f, tenantId: Number(e.target.value) })}
          >
            {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        <label>
          CNPJ do certificado
          <input value={cnpj} inputMode="numeric" disabled={existente} onChange={(e) => setCnpj(e.target.value)} />
          {erro('cnpj')}
        </label>
        <label>
          Descrição
          <input value={f.descricao} maxLength={120} onChange={(e) => setF({ ...f, descricao: e.target.value })} />
          {erro('descricao')}
        </label>
        <label>
          Arquivo do certificado (.pfx / .p12)
          <input
            type="file"
            accept=".pfx,.p12"
            onChange={(e) => setNovoArquivo(e.target.files?.[0]?.name ?? null)}
          />
          {erro('arquivo')}
          <span className={estilos.ajuda}>
            {existente
              ? `Atual: ${f.arquivo}. Envie um novo arquivo só para trocar o certificado.`
              : 'O arquivo e a senha não ficam guardados nesta versão de demonstração.'}
          </span>
        </label>
        {novoArquivo && (
          <label>
            Senha do certificado
            <input type="password" value={senha} autoComplete="new-password" onChange={(e) => setSenha(e.target.value)} />
            {erro('senha')}
          </label>
        )}
        <label>
          Validade
          <input type="date" value={f.validade} onChange={(e) => setF({ ...f, validade: e.target.value })} />
          {erro('validade')}
          <span className={estilos.ajuda}>Informada manualmente por enquanto; o backend lerá do certificado.</span>
        </label>
        <label className={estilos.check}>
          <input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} />
          Ativo
        </label>

        <div className={estilos.rodape}>
          <button type="button" onClick={onCancelar}>Cancelar</button>
          <button type="submit" className={estilos.primario}>Salvar</button>
        </div>
      </form>
    </div>
  );
}
