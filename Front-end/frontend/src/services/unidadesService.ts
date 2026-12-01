const API = 'http://localhost:3001/api';
// api do backend (roda no node.js)


export interface Unidade {
  unidadeGestao: string;
  unidadeGestaoPai: string;
  localizacao: string;
  item: string;
  quantidade: number;
  unidade: string;
  armazem: string;
  lote: string;

  // Novos campos recebidos do Infor LN
  prateleira: string | number | null;
  nivel: string | number | null;
  posicao: string | number | null;

  // Grupo de item (citg) — usado para colorir as caixas por grupo
  grupoItem: string | null;
}

export interface Armazem {
  codigo: string;
  total: number;
}

// Lista de armazéns para os botões de navegação: [{ codigo, total }]
export async function buscarArmazens(): Promise<Armazem[]> {
  const resposta = await fetch(`${API}/armazens`, { cache: 'no-store' });

  if (!resposta.ok) {
    throw new Error('Erro ao consultar armazéns');
  }

  const dados = await resposta.json();

  return dados.armazens;
}

// Sem argumento traz todas as unidades; com armazém, só as dele.
export async function buscarUnidades(
  armazem?: string | null
): Promise<Unidade[]> {
  const url = armazem
    ? `${API}/unidades?armazem=${encodeURIComponent(armazem)}`
    : `${API}/unidades`;

  const resposta = await fetch(url, { cache: 'no-store' });

  if (!resposta.ok) {
    throw new Error('Erro ao consultar unidades');
  }

  const dados = await resposta.json();

  return dados.unidades;
}