// Tokens de cor do Galpão 3D, medidos pixel a pixel nas imagens de referência.
// Os mesmos valores aparecem como variáveis CSS no topo de Galpao3D.module.css.
export const CORES = {
  fundo: '#eef1ee',
  azul: '#3874fc', // azul das barras, caixas e etiquetas
  azulEscuro: '#0246b5', // azul das carretas
  azulClaro: '#88b9fb',
  piso: '#d3d5da',
  pisoLateral: '#e3e5ea',
  asfalto: '#87929f',
  kraft: '#c69c74',
  branco: '#f6f7f9',
  grafite: '#2a2f3a',
  metal: '#c3cad6',
  alerta: '#f0384a',
  atencao: '#fbb143',
} as const;

// Opacidade das prateleiras e caixas "apagadas" durante a pesquisa.
export const OPACIDADE_APAGADA = 0.1;

// Papelão neutro: caixa sem grupo (citg) ou posição com vários grupos.
export const COR_CAIXA_PADRAO = CORES.kraft;

// Paleta dos grupos: só tons de papelão e de azul, como na referência.
const PALETA_GRUPOS = [
  '#3874fc', '#8a6444', '#0246b5', '#ead6be', '#88b9fb',
  '#a9794f', '#5e95f8', '#6b4a30', '#1c5fd6', '#b9d4fb',
];

export function normalizarGrupo(valor: unknown) {
  return String(valor ?? '').trim().toUpperCase();
}

// O mesmo grupo recebe sempre a mesma cor (hash simples do código).
export function corDoGrupo(codigo: string) {
  const chave = normalizarGrupo(codigo);
  if (!chave) return COR_CAIXA_PADRAO;

  let hash = 0;
  for (let i = 0; i < chave.length; i += 1) {
    hash = (hash * 31 + chave.charCodeAt(i)) >>> 0;
  }
  return PALETA_GRUPOS[hash % PALETA_GRUPOS.length];
}

// Um só grupo → a cor dele; nenhum ou vários → papelão neutro.
export function corDaPosicao(grupos: string[]) {
  return grupos.length === 1 ? corDoGrupo(grupos[0]) : COR_CAIXA_PADRAO;
}

// Escurece uma cor #rrggbb por um fator de 0 a 1 (usado na fita da caixa).
export function escurecer(hex: string, fator: number) {
  const limpo = hex.replace('#', '');
  if (limpo.length !== 6) return hex;
  const canal = (inicio: number) =>
    Math.round(parseInt(limpo.slice(inicio, inicio + 2), 16) * (1 - fator))
      .toString(16)
      .padStart(2, '0');
  return `#${canal(0)}${canal(2)}${canal(4)}`;
}
