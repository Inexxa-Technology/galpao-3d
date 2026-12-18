'use client';

import { useState } from 'react';
import { useClientes, type DadosAmbiente } from '../clientes/ClientesContext';
import { lerIonApi, type CredenciaisIon } from '../clientes/ionapi';
import {
  formatarCnpj,
  ORDEM_AMBIENTE,
  ROTULO_AMBIENTE,
  soDigitos,
  type Ambiente,
  type Cliente,
  type TipoAmbiente,
} from '../clientes/tipos';
import { useUsuarios } from '../usuarios/UsuariosContext';
import estilos from './TelaLista.module.css';

type Aviso = { texto: string; erro?: boolean };

export default function ClientesProduto() {
  const { clientes, salvarCliente, salvarAmbiente } = useClientes();
  const { usuarios } = useUsuarios();
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [formCliente, setFormCliente] = useState<Partial<Cliente> | null>(null);
  const [formAmbiente, setFormAmbiente] = useState<{
    cliente: Cliente;
    ambiente?: Ambiente;
  } | null>(null);
  const [testando, setTestando] = useState<number | null>(null);

  // Sem backend: o teste de conexão é só simulado.
  function testar(a: Ambiente) {
    setTestando(a.id);
    setAviso(null);
    setTimeout(() => {
      setTestando(null);
      setAviso({ texto: `Teste de conexão (simulado): ${a.ionTenantId} respondeu OK.` });
    }, 700);
  }

  return (
    <div className={estilos.tela}>
      <header className={estilos.cabecalho}>
        <div>
          <h1>Clientes</h1>
          <p>Tenants, ambientes ION/LN e usuários · dados mockados</p>
        </div>
        <button type="button" className={estilos.primario} onClick={() => setFormCliente({ ativo: true })}>
          Novo cliente
        </button>
      </header>

      {aviso && (
        <div className={`${estilos.banner} ${aviso.erro ? estilos.bannerErro : ''}`}>{aviso.texto}</div>
      )}
      {!clientes.length && <p className={estilos.vazio}>Nenhum cliente cadastrado.</p>}

      {clientes.map((c) => (
        <div key={c.id} className={estilos.card}>
          <div className={estilos.cardTopo}>
            <div>
              <strong>{c.nome}</strong>
              <span className={estilos.sub}>CNPJ {formatarCnpj(c.cnpj)}</span>
              <span className={estilos.sub}>
                {usuarios.filter((u) => u.tenantId === c.id).length} usuário(s)
              </span>
              {!c.ativo && <span className={`${estilos.selo} ${estilos.neutro} ${estilos.sub}`}>Inativo</span>}
            </div>
            <div className={estilos.botoes}>
              <button type="button" className={estilos.sec} onClick={() => setFormCliente(c)}>Editar</button>
              <button
                type="button"
                className={estilos.sec}
                disabled={c.ambientes.length >= ORDEM_AMBIENTE.length}
                onClick={() => setFormAmbiente({ cliente: c })}
              >
                Novo ambiente
              </button>
            </div>
          </div>

          {!c.ambientes.length && <div className={estilos.semItens}>Sem ambientes cadastrados.</div>}
          {[...c.ambientes]
            .sort((a, b) => ORDEM_AMBIENTE.indexOf(a.tipo) - ORDEM_AMBIENTE.indexOf(b.tipo))
            .map((a) => (
              <div key={a.id} className={estilos.ambiente}>
                <span>
                  <strong>{ROTULO_AMBIENTE[a.tipo]}</strong>
                  <span className={estilos.sub}>{a.ionTenantId} · companhia {a.companhiaLn}</span>
                  {!a.ativo && <span className={`${estilos.selo} ${estilos.neutro} ${estilos.sub}`}>Inativo</span>}
                </span>
                <span className={estilos.botoes}>
                  <button type="button" className={estilos.sec} disabled={testando === a.id} onClick={() => testar(a)}>
                    {testando === a.id ? 'Testando…' : 'Testar conexão'}
                  </button>
                  <button type="button" className={estilos.sec} onClick={() => setFormAmbiente({ cliente: c, ambiente: a })}>
                    Editar
                  </button>
                </span>
              </div>
            ))}
        </div>
      ))}

      {formCliente && (
        <ClienteForm
          inicial={formCliente}
          clientes={clientes}
          onCancelar={() => setFormCliente(null)}
          onSalvar={(d) => {
            salvarCliente(d);
            setFormCliente(null);
            setAviso({
              texto: d.id ? 'Cliente atualizado.' : 'Cliente cadastrado. Agora cadastre o ambiente e os usuários.',
            });
          }}
        />
      )}

      {formAmbiente && (
        <AmbienteForm
          cliente={formAmbiente.cliente}
          ambiente={formAmbiente.ambiente}
          clientes={clientes}
          onCancelar={() => setFormAmbiente(null)}
          onSalvar={(d) => {
            salvarAmbiente(formAmbiente.cliente.id, d);
            setFormAmbiente(null);
            setAviso({
              texto: d.id
                ? 'Ambiente atualizado.'
                : 'Ambiente cadastrado. Use "Testar conexão" para validar.',
            });
          }}
        />
      )}
    </div>
  );
}

function ClienteForm({
  inicial,
  clientes,
  onCancelar,
  onSalvar,
}: {
  inicial: Partial<Cliente>;
  clientes: Cliente[];
  onCancelar: () => void;
  onSalvar: (d: { id?: number; nome: string; cnpj: string; ativo: boolean }) => void;
}) {
  const [nome, setNome] = useState(inicial.nome ?? '');
  const [cnpj, setCnpj] = useState(inicial.cnpj ? formatarCnpj(inicial.cnpj) : '');
  const [ativo, setAtivo] = useState(inicial.ativo ?? true);
  const [erros, setErros] = useState<{ nome?: string; cnpj?: string }>({});

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const digitos = soDigitos(cnpj);
    const novo: typeof erros = {};
    if (!nome.trim()) novo.nome = 'Informe o nome.';
    if (!cnpj.trim()) novo.cnpj = 'Informe o CNPJ.';
    else if (digitos.length !== 14) novo.cnpj = 'O CNPJ deve ter 14 dígitos.';
    else if (clientes.some((c) => c.cnpj === digitos && c.id !== inicial.id))
      novo.cnpj = 'Já existe um cliente com este CNPJ.';
    setErros(novo);
    if (Object.keys(novo).length) return;
    onSalvar({ id: inicial.id, nome: nome.trim(), cnpj: digitos, ativo });
  }

  return (
    <div className={estilos.fundo} onClick={onCancelar}>
      <form className={estilos.modal} onClick={(e) => e.stopPropagation()} onSubmit={enviar}>
        <h2>{inicial.id ? 'Editar cliente' : 'Novo cliente'}</h2>
        <label>
          Nome
          <input value={nome} maxLength={120} autoFocus onChange={(e) => setNome(e.target.value)} />
          {erros.nome && <span className={estilos.erro}>{erros.nome}</span>}
        </label>
        <label>
          CNPJ
          <input value={cnpj} inputMode="numeric" onChange={(e) => setCnpj(e.target.value)} />
          {erros.cnpj && <span className={estilos.erro}>{erros.cnpj}</span>}
        </label>
        <label className={estilos.check}>
          <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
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

function AmbienteForm({
  cliente,
  ambiente,
  clientes,
  onCancelar,
  onSalvar,
}: {
  cliente: Cliente;
  ambiente?: Ambiente;
  clientes: Cliente[];
  onCancelar: () => void;
  onSalvar: (d: DadosAmbiente) => void;
}) {
  const existente = Boolean(ambiente);
  const livres = ORDEM_AMBIENTE.filter((t) => !cliente.ambientes.some((a) => a.tipo === t));
  const [tipo, setTipo] = useState<TipoAmbiente>(ambiente?.tipo ?? livres[0]);
  const [companhia, setCompanhia] = useState(ambiente?.companhiaLn ?? '');
  const [ativo, setAtivo] = useState(ambiente?.ativo ?? true);
  const [credenciais, setCredenciais] = useState<CredenciaisIon | null>(null);
  const [nomeArquivo, setNomeArquivo] = useState('');
  const [erros, setErros] = useState<{ companhia?: string; ionapi?: string }>({});

  async function escolherArquivo(arquivo?: File) {
    setCredenciais(null);
    setNomeArquivo(arquivo?.name ?? '');
    if (!arquivo) return;
    try {
      setCredenciais(lerIonApi(await arquivo.text()));
      setErros((e) => ({ ...e, ionapi: undefined }));
    } catch (ex) {
      setErros((e) => ({ ...e, ionapi: 'Arquivo .ionapi inválido: ' + (ex as Error).message }));
    }
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const novo: typeof erros = { ionapi: erros.ionapi };
    if (!companhia.trim()) novo.companhia = 'Informe a companhia LN.';
    if (!existente && !credenciais && !novo.ionapi) novo.ionapi = 'Envie o arquivo .ionapi.';
    if (credenciais) {
      // Um tenant ION só pode estar em um ambiente.
      const duplicado = clientes
        .flatMap((c) => c.ambientes)
        .some((a) => a.ionTenantId === credenciais.ionTenantId && a.id !== ambiente?.id);
      if (duplicado)
        novo.ionapi = `O tenant ION ${credenciais.ionTenantId} já está cadastrado em outro ambiente.`;
    }
    setErros(novo);
    if (novo.companhia || novo.ionapi) return;
    onSalvar({
      id: ambiente?.id,
      tipo,
      companhiaLn: companhia.trim(),
      ativo,
      credenciais: credenciais ?? undefined,
    });
  }

  return (
    <div className={estilos.fundo} onClick={onCancelar}>
      <form className={estilos.modal} onClick={(e) => e.stopPropagation()} onSubmit={enviar}>
        <h2>{existente ? 'Editar ambiente' : 'Novo ambiente'}</h2>
        <p className={estilos.ajuda}>Cliente: <strong>{cliente.nome}</strong></p>

        <label>
          Tipo
          <select value={tipo} disabled={existente} onChange={(e) => setTipo(e.target.value as TipoAmbiente)}>
            {(existente ? [tipo] : livres).map((t) => (
              <option key={t} value={t}>{ROTULO_AMBIENTE[t]}</option>
            ))}
          </select>
        </label>
        <label>
          Companhia LN
          <input value={companhia} maxLength={10} onChange={(e) => setCompanhia(e.target.value)} />
          {erros.companhia && <span className={estilos.erro}>{erros.companhia}</span>}
        </label>
        <label>
          Arquivo .ionapi
          <input type="file" accept=".ionapi,application/json" onChange={(e) => escolherArquivo(e.target.files?.[0])} />
          {erros.ionapi && <span className={estilos.erro}>{erros.ionapi}</span>}
          <span className={estilos.ajuda}>
            Credenciais de Backend Service do ION (com saak/sask). Client secret e secret key não são
            exibidos nem guardados nesta versão.
            {existente && ' Envie um novo arquivo só se quiser trocar as credenciais.'}
          </span>
        </label>

        {(credenciais || ambiente) && (
          <dl className={estilos.dl}>
            <dt>Tenant ION</dt><dd>{(credenciais ?? ambiente)!.ionTenantId}</dd>
            <dt>Client ID</dt><dd>{(credenciais ?? ambiente)!.clientId}</dd>
            <dt>Access key</dt><dd>{(credenciais ?? ambiente)!.serviceAccessKey}</dd>
            <dt>API Gateway</dt><dd>{(credenciais ?? ambiente)!.apiBaseUrl}</dd>
            {credenciais && nomeArquivo && (<><dt>Arquivo</dt><dd>{nomeArquivo}</dd></>)}
          </dl>
        )}

        <label className={estilos.check}>
          <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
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
