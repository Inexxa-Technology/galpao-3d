// Sessão MOCK: guarda no localStorage quem "logou". Será substituída pelo
// JWT do backend; nada aqui é seguro.
export type Ambiente = 'Development' | 'Homologation' | 'Production';

export const ROTULO_AMBIENTE_LOGIN: Record<Ambiente, string> = {
  Development: 'Desenvolvimento',
  Homologation: 'Homologação',
  Production: 'Produção',
};

export interface Sessao { usuarioId: number; ambiente: Ambiente }

const CHAVE = 'sessao-mock';

export function lerSessao(): Sessao | null {
  try {
    const bruto = localStorage.getItem(CHAVE);
    return bruto ? (JSON.parse(bruto) as Sessao) : null;
  } catch {
    return null;
  }
}

export function gravarSessao(s: Sessao) {
  localStorage.setItem(CHAVE, JSON.stringify(s));
  // api.ts envia este valor como Bearer; o backend (sem login por ora) ignora.
  localStorage.setItem('token', 'mock');
}

export function limparSessao() {
  localStorage.removeItem(CHAVE);
  localStorage.removeItem('token');
}
