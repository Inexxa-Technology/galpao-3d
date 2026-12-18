'use client';

import { useState } from 'react';
import { listarTelas, MENU } from '../menu/menuConfig';
import { useClientes } from '../clientes/ClientesContext';
import { useUsuarios } from '../usuarios/UsuariosContext';
import { ehAdmin, ROTULO_PERFIL, type Perfil, type Usuario } from '../usuarios/tipos';
import estilos from './UsuariosProduto.module.css';

const TELAS = listarTelas(MENU);
const GRUPOS = [...new Set(TELAS.map((t) => t.grupo))];

type Rascunho = Omit<Usuario, 'id'> & { id?: number };

export default function UsuariosProduto() {
  const { usuarios: todos, atual, salvar, alternarAtivo } = useUsuarios();
  const { clientes } = useClientes();
  const [form, setForm] = useState<Rascunho | null>(null);
  const [filtroCliente, setFiltroCliente] = useState('');

  const souSuper = atual.perfil === 'superadmin';
  // Admin do cliente não enxerga os superadmins.
  // E só enxerga os usuários do próprio cliente (tenant).
  const usuarios = souSuper
    ? todos.filter((u) => !filtroCliente || String(u.tenantId) === filtroCliente)
    : todos.filter((u) => u.perfil !== 'superadmin' && u.tenantId === atual.tenantId);
  const nomeCliente = (id: number | null) =>
    id === null ? 'Plataforma' : clientes.find((c) => c.id === id)?.nome ?? '—';
  const novoRascunho = (): Rascunho => ({
    nome: '', email: '', perfil: 'usuario', ativo: true, telas: [],
    // Admin do cliente cria no próprio cliente; superadmin escolhe (ou o filtro atual).
    tenantId: souSuper ? (filtroCliente ? Number(filtroCliente) : clientes[0]?.id ?? null) : atual.tenantId,
  });
  // Só superadmin e admin do cliente cadastram usuários e liberam telas.
  const podeGerenciar = ehAdmin(atual.perfil);
  // Admin do cliente não cria nem edita superadmin.
  const perfisPermitidos: Perfil[] = souSuper
    ? ['superadmin', 'admin_cliente', 'usuario']
    : ['admin_cliente', 'usuario'];
  const podeEditar = (u: Usuario) => podeGerenciar && (souSuper || u.perfil !== 'superadmin');

  const valido =
    form &&
    form.nome.trim() &&
    /\S+@\S+\.\S+/.test(form.email) &&
    (form.perfil === 'superadmin' || form.tenantId !== null);

  function alternarTela(id: string) {
    setForm((f) =>
      f && {
        ...f,
        telas: f.telas.includes(id) ? f.telas.filter((t) => t !== id) : [...f.telas, id],
      }
    );
  }

  return (
    <div className={estilos.tela}>
      <header className={estilos.cabecalho}>
        <div>
          <h1>Usuários</h1>
          <p>{usuarios.length} cadastrados · dados mockados</p>
        </div>
        {souSuper && (
          <select value={filtroCliente} onChange={(e) => setFiltroCliente(e.target.value)}>
            <option value="">Todos os clientes</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>{c.nome}</option>
            ))}
          </select>
        )}
        {podeGerenciar && (
          <button type="button" className={estilos.primario} onClick={() => setForm(novoRascunho())}>
            + Novo usuário
          </button>
        )}
      </header>

      <div className={estilos.cartao}>
        <table className={estilos.tabela}>
          <thead>
            <tr>
              <th>Nome</th>
              <th>E-mail</th>
              <th>Cliente</th>
              <th>Perfil</th>
              <th>Acessos</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {usuarios.map((u) => (
              <tr key={u.id} className={u.ativo ? '' : estilos.inativo}>
                <td>{u.nome}</td>
                <td>{u.email}</td>
                <td>{nomeCliente(u.tenantId)}</td>
                <td>
                  <span className={`${estilos.selo} ${estilos[u.perfil]}`}>
                    {ROTULO_PERFIL[u.perfil]}
                  </span>
                </td>
                <td>{ehAdmin(u.perfil) ? 'Todas' : `${u.telas.length} de ${TELAS.length}`}</td>
                <td>{u.ativo ? 'Ativo' : 'Inativo'}</td>
                <td className={estilos.acoes}>
                  {podeEditar(u) && (
                    <>
                      <button type="button" onClick={() => setForm(u)}>Editar</button>
                      <button type="button" onClick={() => alternarAtivo(u.id)}>
                        {u.ativo ? 'Desativar' : 'Ativar'}
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {form && (
        <div className={estilos.fundo} onClick={() => setForm(null)}>
          <form
            className={estilos.modal}
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (!valido) return;
              salvar({
                ...form,
                nome: form.nome.trim(),
                email: form.email.trim(),
                tenantId: form.perfil === 'superadmin' ? null : form.tenantId,
                // Administradores veem tudo: não guarda lista de telas.
                telas: ehAdmin(form.perfil) ? [] : form.telas,
              });
              setForm(null);
            }}
          >
            <h2>{form.id ? 'Editar usuário' : 'Novo usuário'}</h2>

            <label>
              Nome
              <input
                value={form.nome}
                onChange={(e) => setForm({ ...form, nome: e.target.value })}
                autoFocus
              />
            </label>
            <label>
              E-mail
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </label>
            <label>
              Cliente
              <select
                value={form.perfil === 'superadmin' ? '' : form.tenantId ?? ''}
                disabled={!souSuper || form.perfil === 'superadmin'}
                onChange={(e) => setForm({ ...form, tenantId: Number(e.target.value) })}
              >
                {form.perfil === 'superadmin' && <option value="">Plataforma</option>}
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
              </select>
            </label>
            <label>
              Perfil
              <select
                value={form.perfil}
                onChange={(e) => setForm({ ...form, perfil: e.target.value as Perfil })}
              >
                {perfisPermitidos.map((p) => (
                  <option key={p} value={p}>{ROTULO_PERFIL[p]}</option>
                ))}
              </select>
            </label>

            <fieldset disabled={!podeGerenciar || ehAdmin(form.perfil)}>
              <legend>Acessos</legend>
              {ehAdmin(form.perfil) ? (
                <p className={estilos.dica}>Administradores têm todos os acessos.</p>
              ) : (
                GRUPOS.map((grupo) => (
                  <div key={grupo} className={estilos.grupo}>
                    <strong>{grupo}</strong>
                    {TELAS.filter((t) => t.grupo === grupo).map((t) => (
                      <label key={t.id} className={estilos.check}>
                        <input
                          type="checkbox"
                          checked={form.telas.includes(t.id)}
                          onChange={() => alternarTela(t.id)}
                        />
                        {t.rotulo}
                      </label>
                    ))}
                  </div>
                ))
              )}
            </fieldset>

            <div className={estilos.rodape}>
              <button type="button" onClick={() => setForm(null)}>Cancelar</button>
              <button type="submit" className={estilos.primario} disabled={!valido}>
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
